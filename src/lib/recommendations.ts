import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createNotification } from './notifications';
import { sanitizePhotoUrl } from './userActions';
import type {
  FriendRecommendation,
  MediaItem,
  PublicProfile,
  RecommendationAudience,
  UserProfile,
} from '../types';

export function subscribeRecommendations(
  uid: string,
  onData: (items: FriendRecommendation[]) => void
): () => void {
  const q = query(
    collection(db, 'recommendations'),
    where('allowedViewerIds', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: FriendRecommendation[] = [];
      snap.forEach((docSnap) => {
        list.push(docSnap.data() as FriendRecommendation);
      });
      list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      onData(list);
    },
    () => {
      handleFirestoreError(new Error('Falha ao carregar feed'), OperationType.LIST, 'recommendations');
    }
  );
}

export async function createRecommendation(params: {
  profile: UserProfile;
  item: MediaItem;
  audienceType: RecommendationAudience;
  recipient?: PublicProfile;
  acceptedFriendUids: string[];
  note: string;
  spoiler: boolean;
}): Promise<string> {
  const { profile, item, audienceType, recipient, acceptedFriendUids, note, spoiler } = params;
  const recId = `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  if (audienceType === 'direct' && !recipient) {
    throw new Error('Escolha um amigo para enviar a indicação direta.');
  }

  const allowedViewerIds =
    audienceType === 'direct' && recipient
      ? Array.from(new Set([profile.uid, recipient.uid]))
      : Array.from(new Set([profile.uid, ...acceptedFriendUids])).slice(0, 30);

  const authorPhotoURL = sanitizePhotoUrl(profile.photoURL);
  const cleanNote = note.trim().slice(0, 500);

  const payload: Record<string, unknown> = {
    id: recId,
    authorId: profile.uid,
    authorName: (profile.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
    authorHandle: profile.handle,
    ...(authorPhotoURL ? { authorPhotoURL } : {}),
    audienceType,
    ...(audienceType === 'direct' && recipient
      ? {
          recipientId: recipient.uid,
          recipientName: (recipient.displayName || '').trim().slice(0, 80) || 'Amigo',
        }
      : {}),
    allowedViewerIds,
    itemKey: item.itemKey,
    tmdbId: Math.max(1, Math.trunc(Number(item.tmdbId) || 1)),
    mediaType: item.mediaType === 'tv' ? 'tv' : 'movie',
    title: (item.title || '').trim().slice(0, 240) || 'Sem título',
    posterPath: (item.posterPath || '').slice(0, 200),
    releaseDate: (item.releaseDate || '').slice(0, 20),
    voteAverage: Math.max(0, Math.min(10, Number((Number(item.voteAverage) || 0).toFixed(1)))),
    note: cleanNote,
    spoiler: Boolean(spoiler),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'recommendations', recId), payload);
    const targets =
      audienceType === 'direct' && recipient
        ? [recipient.uid]
        : acceptedFriendUids.slice(0, 20);
    await Promise.all(
      targets.map((targetUid) =>
        createNotification({
          recipientUid: targetUid,
          actor: profile,
          type: 'recommendation',
          title: `${profile.displayName} indicou ${item.title}`,
          body:
            cleanNote ||
            (audienceType === 'direct'
              ? 'Indicação direta para você.'
              : 'Nova indicação no Feed de amigos.'),
          targetType: 'feed',
          targetId: item.itemKey,
        })
      )
    );
    return recId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `recommendations/${recId}`);
  }
}

export async function deleteRecommendation(recId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'recommendations', recId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recommendations/${recId}`);
  }
}

export function subscribeRecommendationLikes(
  recId: string,
  onData: (uids: Set<string>) => void
): () => void {
  return onSnapshot(
    collection(db, 'recommendations', recId, 'likes'),
    (snap) => {
      const uids = new Set<string>();
      snap.forEach((docSnap) => {
        uids.add(docSnap.id);
      });
      onData(uids);
    },
    () => {
      // keep UI quiet if listener closes during delete
    }
  );
}

export async function toggleRecommendationLike(
  recId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<void> {
  const ref = doc(db, 'recommendations', recId, 'likes', uid);
  try {
    if (currentlyLiked) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `recommendations/${recId}/likes/${uid}`);
  }
}
