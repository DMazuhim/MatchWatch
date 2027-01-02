import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createNotification } from './notifications';
import type {
  FavoriteMediaRef,
  Friendship,
  InvitePolicy,
  MediaItem,
  PrivacyLevel,
  PublicProfile,
  UserList,
  UserMediaItem,
  UserProfile,
} from '../types';

export const DEFAULT_LIST_ID = 'quero_assistir';
export const MAX_AVATAR_DATA_URL_CHARS = 78000;

export function sanitizePhotoUrl(raw: string | undefined | null): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (
    value.length <= MAX_AVATAR_DATA_URL_CHARS &&
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  ) {
    return value;
  }
  if (value.length <= 500 && /^https?:\/\/\S+$/i.test(value)) {
    return value;
  }
  return '';
}

/**
 * Center-crops and compresses an uploaded avatar photo to a crisp square JPEG data URL
 * so it stores cleanly inside Firestore without requiring external object storage.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Escolha um arquivo de imagem válido (JPG, PNG ou WebP).');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    el.src = objectUrl;
  });

  const side = Math.min(img.width, img.height, 4000);
  const sx = Math.max(0, Math.floor((img.width - side) / 2));
  const sy = Math.max(0, Math.floor((img.height - side) / 2));

  const attempts: Array<{ size: number; quality: number }> = [
    { size: 256, quality: 0.8 },
    { size: 200, quality: 0.72 },
    { size: 160, quality: 0.65 },
  ];

  for (const { size, quality } of attempts) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao processar imagem neste dispositivo.');
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_AVATAR_DATA_URL_CHARS) {
      return dataUrl;
    }
  }

  throw new Error('A foto é muito grande. Escolha uma imagem menor.');
}

function sanitizeIntArray(arr: number[] | undefined, maxLen: number): number[] {
  return Array.from(
    new Set(
      (arr || [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  ).slice(0, maxLen);
}

function sanitizeStringArray(arr: string[] | undefined, maxLen: number, maxStrLen = 60): string[] {
  return (arr || [])
    .map((s) => String(s || '').trim().slice(0, maxStrLen))
    .filter((s) => s.length > 0)
    .slice(0, maxLen);
}

function safeDisplayName(name: string | undefined): string {
  return (name || '').trim().slice(0, 80) || 'Cinéfilo';
}

function sanitizeMediaFields(media: MediaItem) {
  const rawNames =
    media.providerNames && media.providerNames.length > 0
      ? media.providerNames
      : media.providers?.map((p) => p.name) || [];

  return {
    tmdbId: Math.max(1, Math.trunc(Number(media.tmdbId) || 1)),
    mediaType: media.mediaType,
    title: (media.title || '').trim().slice(0, 240) || 'Sem título',
    posterPath: (media.posterPath || '').slice(0, 200),
    backdropPath: (media.backdropPath || '').slice(0, 200),
    overview: (media.overview || '').slice(0, 2000),
    voteAverage: Math.max(0, Math.min(10, Number((Number(media.voteAverage) || 0).toFixed(1)))),
    releaseDate: (media.releaseDate || '').slice(0, 20),
    runtime: Math.max(0, Math.min(2000, Math.trunc(Number(media.runtime) || 0))),
    numberOfSeasons: Math.max(0, Math.min(200, Math.trunc(Number(media.numberOfSeasons) || 0))),
    genreIds: sanitizeIntArray(media.genreIds, 20),
    genres: sanitizeStringArray(media.genres, 20, 60),
    providerIds: sanitizeIntArray(media.providerIds, 30),
    providerNames: sanitizeStringArray(rawNames, 30, 60),
  };
}

export async function updateUserStreamings(
  uid: string,
  profile: UserProfile,
  streamingIds: number[]
): Promise<void> {
  const bounded = sanitizeIntArray(streamingIds, 25);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    streamingIds: bounded,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', uid), {
    displayName: safeDisplayName(profile.displayName),
    handle: profile.handle,
    photoURL: sanitizePhotoUrl(profile.photoURL),
    streamingIds: bounded,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateProfilePhoto(uid: string, rawPhotoUrl: string): Promise<string> {
  const photoURL = sanitizePhotoUrl(rawPhotoUrl);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    photoURL,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', uid), {
    photoURL,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
  return photoURL;
}

export async function updateFavoriteItems(
  uid: string,
  favorites: FavoriteMediaRef[]
): Promise<FavoriteMediaRef[]> {
  const sanitized: FavoriteMediaRef[] = [];
  const seen = new Set<string>();
  for (const item of favorites) {
    if (!item?.itemKey || !/^(movie|tv)_[0-9]+$/.test(item.itemKey) || seen.has(item.itemKey)) {
      continue;
    }
    seen.add(item.itemKey);
    sanitized.push({
      itemKey: item.itemKey,
      tmdbId: Math.max(1, Math.trunc(Number(item.tmdbId) || 1)),
      mediaType: item.mediaType === 'tv' ? 'tv' : 'movie',
      title: (item.title || '').trim().slice(0, 240) || 'Sem título',
      posterPath: (item.posterPath || '').slice(0, 200),
    });
    if (sanitized.length >= 3) break;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    favoriteItems: sanitized,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', uid), {
    favoriteItems: sanitized,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
  return sanitized;
}

export async function updateDisplayNameAndHandle(
  uid: string,
  oldHandle: string,
  newDisplayName: string,
  rawNewHandle: string,
  rawBio?: string
): Promise<{ displayName: string; handle: string; bio?: string }> {
  const displayName = newDisplayName.trim().slice(0, 80);
  const cleanHandle = rawNewHandle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32);
  const cleanBio = rawBio !== undefined ? rawBio.trim().slice(0, 280) : undefined;

  if (displayName.length < 1) {
    throw new Error('Digite um nome válido.');
  }
  if (cleanHandle.length < 3) {
    throw new Error('O @usuário precisa ter pelo menos 3 caracteres (letras, números ou _).');
  }

  if (cleanHandle !== oldHandle) {
    const handleRef = doc(db, 'handles', cleanHandle);
    try {
      const existing = await getDoc(handleRef);
      if (existing.exists() && existing.data().uid !== uid) {
        throw new Error('Este @usuário já está em uso.');
      }
      if (!existing.exists()) {
        await setDoc(handleRef, {
          uid,
          handle: cleanHandle,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('já está em uso')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `handles/${cleanHandle}`);
    }
  }

  const updatePayload: Record<string, unknown> = {
    displayName,
    handle: cleanHandle,
    updatedAt: serverTimestamp(),
  };
  if (cleanBio !== undefined) {
    updatePayload.bio = cleanBio;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), updatePayload);
  batch.update(doc(db, 'publicProfiles', uid), updatePayload);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return { displayName, handle: cleanHandle, bio: cleanBio };
}

export async function createWatchlist(uid: string, name: string): Promise<string> {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Informe um nome para a lista.');
  const listId = `list_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${uid}/lists/${listId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'lists', listId), {
      id: listId,
      ownerId: uid,
      name: cleanName,
      isDefaultWantToWatch: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return listId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function renameWatchlist(uid: string, listId: string, name: string): Promise<void> {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Informe um nome para a lista.');
  const path = `users/${uid}/lists/${listId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'lists', listId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteWatchlist(
  uid: string,
  list: UserList,
  mediaItems: UserMediaItem[]
): Promise<void> {
  if (list.isDefaultWantToWatch) {
    throw new Error('A lista padrão Quero Assistir não pode ser removida.');
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'lists', list.id));
  for (const item of mediaItems) {
    if (item.listIds.includes(list.id)) {
      const nextListIds = item.listIds.filter((id) => id !== list.id);
      batch.update(doc(db, 'users', uid, 'mediaItems', item.itemKey), {
        listIds: nextListIds,
        updatedAt: serverTimestamp(),
      });
    }
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/lists/${list.id}`);
  }
}

export async function syncSharedWantToWatchDoc(
  uid: string,
  ownerName: string,
  media: MediaItem,
  listIds: string[],
  acceptedFriendUids: string[]
): Promise<void> {
  const sharedDocId = `${uid}_${media.itemKey}`;
  const ref = doc(db, 'sharedWantToWatch', sharedDocId);
  try {
    if (listIds.length === 0) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await deleteDoc(ref);
      }
      return;
    }

    const allowedViewerIds = Array.from(new Set([uid, ...acceptedFriendUids])).slice(0, 30);
    const snap = await getDoc(ref);
    const base = sanitizeMediaFields(media);
    const cleanOwnerName = safeDisplayName(ownerName);

    if (snap.exists()) {
      await updateDoc(ref, {
        ownerName: cleanOwnerName,
        allowedViewerIds,
        listIds,
        runtime: base.runtime,
        numberOfSeasons: base.numberOfSeasons,
        providerIds: base.providerIds,
        providerNames: base.providerNames,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        itemKey: media.itemKey,
        ownerId: uid,
        ownerName: cleanOwnerName,
        allowedViewerIds,
        listIds,
        ...base,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sharedWantToWatch/${sharedDocId}`);
  }
}

export async function toggleMediaInList(
  uid: string,
  ownerName: string,
  media: MediaItem,
  existingItem: UserMediaItem | undefined,
  listId: string,
  acceptedFriendUids: string[]
): Promise<void> {
  const itemRef = doc(db, 'users', uid, 'mediaItems', media.itemKey);
  const currentListIds = existingItem?.listIds || [];
  const existsInList = currentListIds.includes(listId);
  const nextListIds = existsInList
    ? currentListIds.filter((id) => id !== listId)
    : Array.from(new Set([...currentListIds, listId])).slice(0, 25);

  const sanitized = sanitizeMediaFields(media);
  try {
    if (existingItem) {
      await updateDoc(itemRef, {
        listIds: nextListIds,
        runtime: sanitized.runtime,
        numberOfSeasons: sanitized.numberOfSeasons,
        providerIds: sanitized.providerIds,
        providerNames: sanitized.providerNames,
        genres: sanitized.genres,
        genreIds: sanitized.genreIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(itemRef, {
        itemKey: media.itemKey,
        ownerId: uid,
        ...sanitized,
        listIds: nextListIds,
        watched: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncSharedWantToWatchDoc(
      uid,
      ownerName,
      media,
      nextListIds,
      acceptedFriendUids
    );
    if (!existsInList) {
      await updateDoc(doc(db, 'users', uid, 'lists', listId), {
        lastAddedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // The media item was saved, but a stale list document was removed.
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems/${media.itemKey}`);
  }
}

export async function toggleWatchedMedia(
  uid: string,
  media: MediaItem,
  existingItem: UserMediaItem | undefined,
  watched: boolean,
  userRating?: number
): Promise<void> {
  const itemRef = doc(db, 'users', uid, 'mediaItems', media.itemKey);
  const sanitized = sanitizeMediaFields(media);

  try {
    if (existingItem) {
      const payload: Record<string, unknown> = {
        watched,
        watchedAt: watched ? serverTimestamp() : null,
        runtime: sanitized.runtime,
        numberOfSeasons: sanitized.numberOfSeasons,
        providerIds: sanitized.providerIds,
        providerNames: sanitized.providerNames,
        updatedAt: serverTimestamp(),
      };
      if (userRating !== undefined) {
        payload.userRating = Math.max(0, Math.min(10, Number(userRating)));
      }
      if (existingItem.mediaType === 'tv') {
        if (!watched) {
          payload.watchedEpisodes = {};
          payload.watchedEpisodesCount = 0;
          payload.nextEpisodeToAirLabel = '';
        } else {
          payload.watchedEpisodes = {};
          payload.nextEpisodeToAirLabel = '__COMPLETED__';
        }
      }
      await updateDoc(itemRef, payload);
    } else {
      const docData: Record<string, unknown> = {
        itemKey: media.itemKey,
        ownerId: uid,
        ...sanitized,
        listIds: [],
        watched,
        watchedAt: watched ? serverTimestamp() : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (watched && media.mediaType === 'tv') {
        docData.nextEpisodeToAirLabel = '__COMPLETED__';
      }
      if (userRating !== undefined) {
        docData.userRating = Math.max(0, Math.min(10, Number(userRating)));
      }
      await setDoc(itemRef, docData);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems/${media.itemKey}`);
  }
}

function countWatchedEpisodes(map: Record<string, number[]>): number {
  let total = 0;
  for (const list of Object.values(map)) {
    if (Array.isArray(list)) total += list.length;
  }
  return total;
}

export async function toggleEpisodeWatched(
  uid: string,
  media: MediaItem,
  existingItem: UserMediaItem | undefined,
  seasonNumber: number,
  episodeNumber: number,
  markWatched?: boolean
): Promise<Record<string, number[]>> {
  const sKey = String(Math.max(0, Math.trunc(seasonNumber)));
  const epNum = Math.max(0, Math.trunc(episodeNumber));
  const currentMap: Record<string, number[]> = { ...(existingItem?.watchedEpisodes || {}) };
  const currentSeasonEps = new Set<number>(Array.isArray(currentMap[sKey]) ? currentMap[sKey] : []);
  const shouldWatch = markWatched !== undefined ? markWatched : !currentSeasonEps.has(epNum);

  if (shouldWatch) {
    currentSeasonEps.add(epNum);
  } else {
    currentSeasonEps.delete(epNum);
  }

  const nextSeasonArr = Array.from(currentSeasonEps).sort((a, b) => a - b);
  if (nextSeasonArr.length > 0) {
    currentMap[sKey] = nextSeasonArr;
  } else {
    delete currentMap[sKey];
  }

  const totalCount = countWatchedEpisodes(currentMap);
  const nextWatched = totalCount > 0;
  const itemRef = doc(db, 'users', uid, 'mediaItems', media.itemKey);
  const sanitized = sanitizeMediaFields(media);

  try {
    if (existingItem) {
      const payload: Record<string, unknown> = {
        watchedEpisodes: currentMap,
        watchedEpisodesCount: totalCount,
        watched: nextWatched,
        watchedAt: nextWatched ? serverTimestamp() : null,
        runtime: sanitized.runtime,
        numberOfSeasons: sanitized.numberOfSeasons,
        providerIds: sanitized.providerIds,
        providerNames: sanitized.providerNames,
        updatedAt: serverTimestamp(),
      };
      if (existingItem.nextEpisodeToAirLabel === '__COMPLETED__') {
        payload.nextEpisodeToAirLabel = '';
      }
      await updateDoc(itemRef, payload);
    } else {
      await setDoc(itemRef, {
        itemKey: media.itemKey,
        ownerId: uid,
        ...sanitized,
        listIds: [],
        watched: nextWatched,
        watchedAt: nextWatched ? serverTimestamp() : null,
        watchedEpisodes: currentMap,
        watchedEpisodesCount: totalCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return currentMap;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems/${media.itemKey}`);
    return currentMap;
  }
}

export async function toggleSeasonWatched(
  uid: string,
  media: MediaItem,
  existingItem: UserMediaItem | undefined,
  seasonNumber: number,
  episodeNumbers: number[],
  markAllWatched: boolean
): Promise<Record<string, number[]>> {
  const sKey = String(Math.max(0, Math.trunc(seasonNumber)));
  const currentMap: Record<string, number[]> = { ...(existingItem?.watchedEpisodes || {}) };

  if (markAllWatched && episodeNumbers.length > 0) {
    const clean = Array.from(
      new Set(episodeNumbers.map((n) => Math.max(0, Math.trunc(n))))
    ).sort((a, b) => a - b);
    currentMap[sKey] = clean;
  } else {
    delete currentMap[sKey];
  }

  const totalCount = countWatchedEpisodes(currentMap);
  const nextWatched = totalCount > 0;
  const itemRef = doc(db, 'users', uid, 'mediaItems', media.itemKey);
  const sanitized = sanitizeMediaFields(media);

  try {
    if (existingItem) {
      const payload: Record<string, unknown> = {
        watchedEpisodes: currentMap,
        watchedEpisodesCount: totalCount,
        watched: nextWatched,
        watchedAt: nextWatched ? serverTimestamp() : null,
        runtime: sanitized.runtime,
        numberOfSeasons: sanitized.numberOfSeasons,
        providerIds: sanitized.providerIds,
        providerNames: sanitized.providerNames,
        updatedAt: serverTimestamp(),
      };
      if (existingItem.nextEpisodeToAirLabel === '__COMPLETED__') {
        payload.nextEpisodeToAirLabel = '';
      }
      await updateDoc(itemRef, payload);
    } else {
      await setDoc(itemRef, {
        itemKey: media.itemKey,
        ownerId: uid,
        ...sanitized,
        listIds: [],
        watched: nextWatched,
        watchedAt: nextWatched ? serverTimestamp() : null,
        watchedEpisodes: currentMap,
        watchedEpisodesCount: totalCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return currentMap;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems/${media.itemKey}`);
    return currentMap;
  }
}

export async function markTvProgressUpTo(
  uid: string,
  media: MediaItem,
  existingItem: UserMediaItem,
  seasons: Array<{ seasonNumber: number; episodeCount: number; airDate?: string }>,
  targetSeason: number,
  targetEpisode: number
): Promise<Record<string, number[]>> {
  const today = new Date().toISOString().slice(0, 10);
  const nextMap: Record<string, number[]> = {};
  const sorted = [...seasons]
    .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  for (const s of sorted) {
    if (s.airDate && s.airDate > today && s.seasonNumber > targetSeason) break;
    if (s.seasonNumber < targetSeason) {
      nextMap[String(s.seasonNumber)] = Array.from({ length: s.episodeCount }, (_, i) => i + 1);
    } else if (s.seasonNumber === targetSeason) {
      const cap = Math.min(targetEpisode, s.episodeCount);
      nextMap[String(s.seasonNumber)] = Array.from({ length: cap }, (_, i) => i + 1);
      break;
    }
  }

  const totalCount = Math.max(
    countWatchedEpisodes(nextMap),
    (existingItem.watchedEpisodesCount || 0) + 1
  );
  const itemRef = doc(db, 'users', uid, 'mediaItems', media.itemKey);

  try {
    const payload: Record<string, unknown> = {
      watchedEpisodes: nextMap,
      watchedEpisodesCount: totalCount,
      watched: true,
      watchedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (existingItem.nextEpisodeToAirLabel === '__COMPLETED__') {
      payload.nextEpisodeToAirLabel = '';
    }
    await updateDoc(itemRef, payload);
    return nextMap;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems/${media.itemKey}`);
    return existingItem.watchedEpisodes || {};
  }
}

export async function syncNextEpisodeInfo(
  uid: string,
  itemKey: string,
  nextEpisodeToAirDate: string,
  nextEpisodeToAirLabel: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'mediaItems', itemKey), {
      nextEpisodeToAirDate: (nextEpisodeToAirDate || '').slice(0, 24),
      nextEpisodeToAirLabel: (nextEpisodeToAirLabel || '').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical metadata enrichment
  }
}

export async function completeOnboarding(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      onboardingCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updatePrivacySettings(
  uid: string,
  privacyLevel: PrivacyLevel,
  allowInvitesFrom: InvitePolicy
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    privacyLevel,
    allowInvitesFrom,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicProfiles', uid), {
    privacyLevel,
    allowInvitesFrom,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function toggleDismissedSuggestion(
  uid: string,
  currentKeys: string[],
  itemKey: string
): Promise<string[]> {
  if (!/^(movie|tv)_[0-9]+$/.test(itemKey)) return currentKeys;
  const exists = currentKeys.includes(itemKey);
  const next = exists
    ? currentKeys.filter((k) => k !== itemKey)
    : Array.from(new Set([itemKey, ...currentKeys])).slice(0, 200);
  try {
    await updateDoc(doc(db, 'users', uid), {
      dismissedKeys: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    return currentKeys;
  }
}

export async function toggleStreamingAlert(
  uid: string,
  currentKeys: string[],
  itemKey: string
): Promise<string[]> {
  if (!/^(movie|tv)_[0-9]+$/.test(itemKey)) return currentKeys;
  const exists = currentKeys.includes(itemKey);
  const next = exists
    ? currentKeys.filter((k) => k !== itemKey)
    : Array.from(new Set([itemKey, ...currentKeys])).slice(0, 100);
  try {
    await updateDoc(doc(db, 'users', uid), {
      streamingAlertKeys: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    return currentKeys;
  }
}

export async function syncPublicProfileStats(
  uid: string,
  mediaItems: UserMediaItem[]
): Promise<void> {
  const watched = mediaItems.filter((i) => i.watched);
  let movieCount = 0;
  let tvCount = 0;
  let totalMinutes = 0;
  const genreCounts = new Map<string, number>();

  for (const item of watched) {
    if (item.mediaType === 'tv') {
      tvCount += 1;
      const eps =
        item.watchedEpisodesCount && item.watchedEpisodesCount > 0
          ? item.watchedEpisodesCount
          : 1;
      totalMinutes += (item.runtime || 45) * eps;
    } else {
      movieCount += 1;
      totalMinutes += item.runtime || 0;
    }
    for (const g of item.genres || []) {
      const name = String(g || '').trim();
      if (name) genreCounts.set(name, (genreCounts.get(name) || 0) + 1);
    }
  }

  const topGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name.slice(0, 40));

  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      watchedCount: watched.length,
      movieCount,
      tvCount,
      totalHours: Math.round(totalMinutes / 60),
      topGenres,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking background summary update
  }
}

export async function deleteUserAccountData(
  uid: string,
  mediaItems: UserMediaItem[],
  lists: UserList[]
): Promise<void> {
  const batch = writeBatch(db);
  for (const item of mediaItems.slice(0, 200)) {
    batch.delete(doc(db, 'users', uid, 'mediaItems', item.itemKey));
  }
  for (const l of lists.slice(0, 30)) {
    batch.delete(doc(db, 'users', uid, 'lists', l.id));
  }
  batch.delete(doc(db, 'publicProfiles', uid));
  batch.delete(doc(db, 'users', uid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

export async function sendFriendRequestByHandle(
  currentUser: UserProfile,
  rawHandle: string
): Promise<PublicProfile> {
  const cleanHandle = rawHandle
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
  if (cleanHandle.length < 3) {
    throw new Error('Digite um @usuário válido com pelo menos 3 caracteres.');
  }
  if (cleanHandle === currentUser.handle) {
    throw new Error('Você não pode adicionar a si mesmo.');
  }

  let targetUid = '';
  try {
    const handleSnap = await getDoc(doc(db, 'handles', cleanHandle));
    if (!handleSnap.exists()) {
      throw new Error(`Usuário @${cleanHandle} não encontrado.`);
    }
    targetUid = handleSnap.data().uid;
  } catch (err) {
    if (err instanceof Error && err.message.includes('não encontrado')) throw err;
    handleFirestoreError(err, OperationType.GET, `handles/${cleanHandle}`);
  }

  let targetProfile: PublicProfile;
  try {
    const profSnap = await getDoc(doc(db, 'publicProfiles', targetUid));
    if (!profSnap.exists()) {
      throw new Error('Perfil público do usuário não encontrado.');
    }
    targetProfile = profSnap.data() as PublicProfile;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Perfil público')) throw err;
    handleFirestoreError(err, OperationType.GET, `publicProfiles/${targetUid}`);
  }

  const pairIds = [currentUser.uid, targetUid].sort();
  const friendshipId = `${pairIds[0]}__${pairIds[1]}`;

  try {
    const existing = await getDoc(doc(db, 'friendships', friendshipId));
    if (existing.exists()) {
      const status = existing.data().status;
      throw new Error(
        status === 'accepted'
          ? `Você e @${targetProfile.handle} já são amigos.`
          : `Já existe um convite pendente com @${targetProfile.handle}.`
      );
    }

    await setDoc(doc(db, 'friendships', friendshipId), {
      requesterId: currentUser.uid,
      recipientId: targetUid,
      participantIds: pairIds,
      status: 'pending',
      requesterName: safeDisplayName(currentUser.displayName),
      recipientName: safeDisplayName(targetProfile.displayName),
      requesterHandle: currentUser.handle,
      recipientHandle: targetProfile.handle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientUid: targetUid,
      actor: currentUser,
      type: 'friend_request',
      title: `${safeDisplayName(currentUser.displayName)} enviou um convite`,
      body: `@${currentUser.handle} quer ser seu amigo no CineMatch.`,
      targetType: 'friends',
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('já são amigos') || err.message.includes('convite pendente'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `friendships/${friendshipId}`);
  }

  return targetProfile;
}

export async function acceptFriendRequest(
  uid: string,
  ownerName: string,
  friendship: Friendship,
  wantToWatchItems: UserMediaItem[],
  allAcceptedFriendUids: string[]
): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendships', friendship.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    const nextFriends = Array.from(
      new Set([...allAcceptedFriendUids, friendship.requesterId, friendship.recipientId])
    ).filter((id) => id !== uid);

    await syncAllSharedWantToWatch(uid, ownerName, wantToWatchItems, nextFriends);

    if (friendship.requesterId !== uid) {
      await createNotification({
        recipientUid: friendship.requesterId,
        actor: {
          uid,
          displayName: ownerName,
          handle: friendship.recipientHandle || 'amigo',
        },
        type: 'friend_accepted',
        title: `${safeDisplayName(ownerName)} aceitou seu convite`,
        body: 'Agora vocês podem indicar filmes e criar salas de Match juntos.',
        targetType: 'feed',
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendship.id}`);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
  }
}

export async function syncAllSharedWantToWatch(
  uid: string,
  ownerName: string,
  wantToWatchItems: UserMediaItem[],
  acceptedFriendUids: string[]
): Promise<void> {
  const allowedViewerIds = Array.from(new Set([uid, ...acceptedFriendUids])).slice(0, 30);
  const cleanOwnerName = safeDisplayName(ownerName);

  try {
    const q = query(
      collection(db, 'sharedWantToWatch'),
      where('allowedViewerIds', 'array-contains', uid)
    );
    const snap = await getDocs(q);

    const existingDocs = new Map<string, (typeof snap.docs)[number]>();
    snap.forEach((docSnap) => {
      if (docSnap.data().ownerId === uid) {
        existingDocs.set(docSnap.id, docSnap);
      }
    });

    const wantedById = new Map<string, UserMediaItem>();
    for (const item of wantToWatchItems) {
      if (item.itemKey && /^(movie|tv)_[0-9]+$/.test(item.itemKey)) {
        wantedById.set(`${uid}_${item.itemKey}`, item);
      }
    }

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    existingDocs.forEach((docSnap, docId) => {
      const item = wantedById.get(docId);
      if (!item) {
        ops.push((b) => b.delete(docSnap.ref));
      } else {
        const sanitized = sanitizeMediaFields(item);
        ops.push((b) =>
          b.update(docSnap.ref, {
            ownerName: cleanOwnerName,
            allowedViewerIds,
            listIds: item.listIds || [],
            runtime: sanitized.runtime,
            numberOfSeasons: sanitized.numberOfSeasons,
            providerIds: sanitized.providerIds,
            providerNames: sanitized.providerNames,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });

    wantedById.forEach((item, docId) => {
      if (!existingDocs.has(docId)) {
        ops.push((b) =>
          b.set(doc(db, 'sharedWantToWatch', docId), {
            itemKey: item.itemKey,
            ownerId: uid,
            ownerName: cleanOwnerName,
            allowedViewerIds,
            listIds: item.listIds || [],
            ...sanitizeMediaFields(item),
            updatedAt: serverTimestamp(),
          })
        );
      }
    });

    // Commit in chunks of 350 to stay safely below Firestore's 500-op batch limit
    const CHUNK_SIZE = 350;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      for (const apply of chunk) {
        apply(batch);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sharedWantToWatch');
  }
}
