import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createNotification } from './notifications';
import { sanitizePhotoUrl } from './userActions';
import type { ForumScopeType, UserProfile } from '../types';

export const MAX_INLINE_MEDIA_CHARS = 340000;

export function buildForumScopeKey(
  itemKey: string,
  scopeType: ForumScopeType,
  seasonNumber?: number,
  episodeNumber?: number
): string {
  if (scopeType === 'season' && seasonNumber !== undefined) {
    return `${itemKey}_s${Math.max(0, Math.trunc(seasonNumber))}`;
  }
  if (
    scopeType === 'episode' &&
    seasonNumber !== undefined &&
    episodeNumber !== undefined
  ) {
    return `${itemKey}_s${Math.max(0, Math.trunc(seasonNumber))}_e${Math.max(
      0,
      Math.trunc(episodeNumber)
    )}`;
  }
  return `${itemKey}_main`;
}

export function isValidForumMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > MAX_INLINE_MEDIA_CHARS) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Compresses an uploaded image file for Firestore inline storage.
 * Keeps small animated GIFs intact so animation is preserved.
 */
export async function processImageFileForForum(
  file: File
): Promise<{ mediaUrl: string; mediaType: 'image' | 'gif' }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Escolha um arquivo de imagem válido (JPG, PNG, WebP ou GIF).');
  }

  // Keep small animated GIFs without canvas re-encoding
  if (file.type === 'image/gif') {
    const dataUrl = await readFileAsDataUrl(file);
    if (dataUrl.length <= MAX_INLINE_MEDIA_CHARS) {
      return { mediaUrl: dataUrl, mediaType: 'gif' };
    }
    throw new Error(
      'Esse GIF é muito grande para envio direto (limite ~250 KB). Cole o link do GIF pelo Giphy/Tenor.'
    );
  }

  // Resize/compress regular photos on canvas
  const img = await loadImageFromFile(file);
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 820, quality: 0.72 },
    { maxDim: 680, quality: 0.62 },
    { maxDim: 540, quality: 0.54 },
  ];

  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível processar a imagem neste dispositivo.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_INLINE_MEDIA_CHARS) {
      return { mediaUrl: dataUrl, mediaType: 'image' };
    }
  }

  throw new Error('A imagem é muito grande. Tente uma foto menor.');
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível abrir a imagem selecionada.'));
    };
    img.src = objectUrl;
  });
}

export async function createForumPost(params: {
  author: UserProfile;
  itemKey: string;
  scopeType: ForumScopeType;
  seasonNumber?: number;
  episodeNumber?: number;
  content: string;
  spoiler: boolean;
  rating?: number;
  parentId?: string;
  replyToName?: string;
  replyToUid?: string;
  mediaTitle?: string;
  mediaType?: 'image' | 'gif';
  mediaUrl?: string;
}): Promise<string> {
  const cleanContent = params.content.trim().slice(0, 1500);
  const cleanMediaUrl = params.mediaUrl?.trim() || '';
  const hasMedia = cleanMediaUrl.length > 0;

  if (!cleanContent && !hasMedia) {
    throw new Error('Escreva um comentário ou anexe uma foto/GIF.');
  }
  if (hasMedia && !isValidForumMediaUrl(cleanMediaUrl)) {
    throw new Error('Link de imagem/GIF inválido ou grande demais.');
  }

  const scopeKey = buildForumScopeKey(
    params.itemKey,
    params.scopeType,
    params.seasonNumber,
    params.episodeNumber
  );

  const postId = `post_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const payload: Record<string, unknown> = {
    id: postId,
    itemKey: params.itemKey,
    scopeType: params.scopeType,
    scopeKey,
    authorId: params.author.uid,
    authorName: (params.author.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
    authorHandle: params.author.handle,
    authorPhotoURL: sanitizePhotoUrl(params.author.photoURL),
    content: cleanContent,
    spoiler: Boolean(params.spoiler),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.scopeType === 'season' || params.scopeType === 'episode') {
    payload.seasonNumber = Math.max(0, Math.trunc(params.seasonNumber ?? 0));
  }
  if (params.scopeType === 'episode') {
    payload.episodeNumber = Math.max(0, Math.trunc(params.episodeNumber ?? 0));
  }
  if (params.rating !== undefined && params.rating > 0) {
    payload.rating = Math.max(0, Math.min(10, Math.round(params.rating * 10) / 10));
  }
  if (params.parentId) {
    payload.parentId = params.parentId;
  }
  if (params.replyToName) {
    payload.replyToName = params.replyToName.trim().slice(0, 80);
  }
  if (hasMedia) {
    payload.mediaType = params.mediaType || 'image';
    payload.mediaUrl = cleanMediaUrl;
  }

  try {
    await setDoc(doc(db, 'forumPosts', postId), payload);
    if (params.replyToUid && params.replyToUid !== params.author.uid) {
      await createNotification({
        recipientUid: params.replyToUid,
        actor: params.author,
        type: 'forum_reply',
        title: `${params.author.displayName} respondeu seu comentário`,
        body: params.mediaTitle
          ? `Em ${params.mediaTitle}: ${cleanContent.slice(0, 120) || 'Enviou uma mídia.'}`
          : cleanContent.slice(0, 140) || 'Respondeu no fórum.',
        targetType: 'media',
        targetId: params.itemKey,
      });
    }
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `forumPosts/${postId}`);
  }
}

export async function updateForumPost(
  postId: string,
  content: string,
  spoiler: boolean
): Promise<void> {
  const cleanContent = content.trim().slice(0, 1500);
  try {
    await updateDoc(doc(db, 'forumPosts', postId), {
      content: cleanContent,
      spoiler: Boolean(spoiler),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `forumPosts/${postId}`);
  }
}

export async function deleteForumPost(postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'forumPosts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `forumPosts/${postId}`);
  }
}

export async function toggleForumReaction(params: {
  postId: string;
  scopeKey: string;
  uid: string;
  nextType: 'like' | 'dislike';
  currentType?: 'like' | 'dislike';
}): Promise<void> {
  const reactionId = `${params.postId}__${params.uid}`;
  const ref = doc(db, 'forumReactions', reactionId);

  try {
    if (params.currentType === params.nextType) {
      await deleteDoc(ref);
      return;
    }

    await setDoc(ref, {
      postId: params.postId,
      scopeKey: params.scopeKey,
      uid: params.uid,
      type: params.nextType,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `forumReactions/${reactionId}`);
  }
}
