import {
  collection,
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
import { DEFAULT_LIST_ID, sanitizePhotoUrl } from './userActions';
import type {
  MatchCandidate,
  MatchParticipant,
  MediaItem,
  MediaTypeFilter,
  PublicProfile,
  UserMediaItem,
  UserProfile,
} from '../types';

function generateSessionCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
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

function safeName(name: string | undefined): string {
  return (name || '').trim().slice(0, 60) || 'Cinéfilo';
}

function sanitizeCandidateFields(item: MediaItem) {
  const rawNames =
    item.providerNames && item.providerNames.length > 0
      ? item.providerNames
      : item.providers?.map((p) => p.name) || [];

  return {
    tmdbId: Math.max(1, Math.trunc(Number(item.tmdbId) || 1)),
    mediaType: item.mediaType,
    title: (item.title || '').trim().slice(0, 240) || 'Sem título',
    posterPath: (item.posterPath || '').slice(0, 200),
    backdropPath: (item.backdropPath || '').slice(0, 200),
    overview: (item.overview || '').slice(0, 2000),
    voteAverage: Math.max(0, Math.min(10, Number((Number(item.voteAverage) || 0).toFixed(1)))),
    releaseDate: (item.releaseDate || '').slice(0, 20),
    runtime: Math.max(0, Math.min(2000, Math.trunc(Number(item.runtime) || 0))),
    numberOfSeasons: Math.max(0, Math.min(200, Math.trunc(Number(item.numberOfSeasons) || 0))),
    genreIds: sanitizeIntArray(item.genreIds, 20),
    genres: sanitizeStringArray(item.genres, 20, 60),
    providerIds: sanitizeIntArray(item.providerIds, 30),
    providerNames: sanitizeStringArray(rawNames, 30, 60),
  };
}

export function passesSessionFilter(
  media: MediaItem,
  session: {
    mediaTypeFilter: MediaTypeFilter;
    minRating: number;
    maxRuntime: number;
  }
): boolean {
  if (session.mediaTypeFilter && session.mediaTypeFilter !== 'all' && media.mediaType !== session.mediaTypeFilter) {
    return false;
  }
  if (session.minRating > 0 && Number(media.voteAverage || 0) < session.minRating) return false;
  if (session.maxRuntime > 0 && Number(media.runtime || 0) > 0 && Number(media.runtime) > session.maxRuntime) {
    return false;
  }
  return true;
}

export async function createGroupMatchSession(params: {
  currentUser: UserProfile;
  selectedFriends: PublicProfile[];
  mySelectedList: UserMediaItem[];
  selectedListId: string;
  selectedListName: string;
  matchRule: 'all' | 'majority';
  mediaTypeFilter: MediaTypeFilter;
  minRating: number;
  maxRuntime: number;
}): Promise<string> {
  const {
    currentUser,
    selectedFriends,
    mySelectedList,
    selectedListId,
    selectedListName,
    matchRule,
    mediaTypeFilter,
    minRating,
    maxRuntime,
  } = params;

  const participantIds = Array.from(
    new Set([currentUser.uid, ...selectedFriends.map((f) => f.uid)])
  ).slice(0, 15);

  const sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const code = generateSessionCode();

  // Gather sharedWantToWatch items from selected friends + current user's wantToWatch
  const candidateMap = new Map<
    string,
    {
      media: MediaItem;
      addedByUids: string[];
      addedByNames: string[];
    }
  >();

  const addCandidate = (media: MediaItem, uid: string, name: string) => {
    if (!media.itemKey || !/^(movie|tv)_[0-9]+$/.test(media.itemKey)) return;
    if (!passesSessionFilter(media, { mediaTypeFilter, minRating, maxRuntime })) return;

    const existing = candidateMap.get(media.itemKey);
    const cleanName = safeName(name);
    if (existing) {
      if (!existing.addedByUids.includes(uid) && existing.addedByUids.length < 15) {
        existing.addedByUids.push(uid);
        existing.addedByNames.push(cleanName);
      }
    } else {
      candidateMap.set(media.itemKey, {
        media,
        addedByUids: [uid],
        addedByNames: [cleanName],
      });
    }
  };

  for (const item of mySelectedList) {
    addCandidate(item, currentUser.uid, currentUser.displayName);
  }

  if (selectedFriends.length > 0) {
    try {
      const q = query(
        collection(db, 'sharedWantToWatch'),
        where('allowedViewerIds', 'array-contains', currentUser.uid)
      );
      const snap = await getDocs(q);
      const selectedSet = new Set(selectedFriends.map((f) => f.uid));
      snap.forEach((d) => {
        const data = d.data() as MediaItem & { ownerId: string; ownerName: string };
        if (selectedSet.has(data.ownerId)) {
          addCandidate(data, data.ownerId, data.ownerName || 'Amigo');
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'sharedWantToWatch');
    }
  }

  const batch = writeBatch(db);
  const sessionRef = doc(db, 'matchSessions', sessionId);
  batch.set(sessionRef, {
    id: sessionId,
    code,
    creatorId: currentUser.uid,
    participantIds,
    matchRule,
    status: 'active',
    mediaTypeFilter,
    minRating,
    maxRuntime,
    creatorListId: selectedListId,
    creatorListName: selectedListName.slice(0, 60),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'sessionCodes', code), {
    code,
    sessionId,
    creatorId: currentUser.uid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'matchSessions', sessionId, 'participants', currentUser.uid), {
    uid: currentUser.uid,
    displayName: (currentUser.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
    photoURL: sanitizePhotoUrl(currentUser.photoURL),
    streamingIds: sanitizeIntArray(currentUser.streamingIds, 25),
    selectedListId,
    selectedListName: selectedListName.slice(0, 60),
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `matchSessions/${sessionId}`);
  }

  // Write pooled candidates in safe chunks
  const entries = Array.from(candidateMap.entries()).slice(0, 180);
  const CHUNK_SIZE = 150;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    const candBatch = writeBatch(db);
    for (const [itemKey, entry] of chunk) {
      candBatch.set(doc(db, 'matchSessions', sessionId, 'candidates', itemKey), {
        itemKey,
        ...sanitizeCandidateFields(entry.media),
        addedByUids: entry.addedByUids.slice(0, 15),
        addedByNames: entry.addedByNames.slice(0, 15),
        createdAt: serverTimestamp(),
      });
    }
    try {
      await candBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `matchSessions/${sessionId}/candidates`);
    }
  }

  return sessionId;
}

export async function joinSessionByCode(
  rawCode: string,
  currentUser: UserProfile,
  mySelectedList: UserMediaItem[],
  selectedListId: string,
  selectedListName: string
): Promise<string> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6) {
    throw new Error('Digite o código de 6 caracteres da sessão.');
  }

  let sessionId = '';
  try {
    const codeSnap = await getDoc(doc(db, 'sessionCodes', code));
    if (!codeSnap.exists()) {
      throw new Error(`Sessão com código ${code} não encontrada.`);
    }
    sessionId = codeSnap.data().sessionId;
  } catch (err) {
    if (err instanceof Error && err.message.includes('não encontrada')) throw err;
    handleFirestoreError(err, OperationType.GET, `sessionCodes/${code}`);
  }

  const sessionRef = doc(db, 'matchSessions', sessionId);
  let sessionData: {
    creatorId?: string;
    code?: string;
    participantIds: string[];
    status: string;
    mediaTypeFilter: MediaTypeFilter;
    minRating: number;
    maxRuntime: number;
  };
  try {
    const sessSnap = await getDoc(sessionRef);
    if (!sessSnap.exists()) {
      throw new Error('Sessão não existe mais.');
    }
    sessionData = sessSnap.data() as typeof sessionData;
    if (sessionData.status === 'closed') {
      throw new Error('Esta sessão já foi encerrada.');
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('não existe') || err.message.includes('encerrada'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `matchSessions/${sessionId}`);
  }

  // Add user if not already in participantIds
  if (!sessionData.participantIds.includes(currentUser.uid)) {
    if (sessionData.participantIds.length >= 15) {
      throw new Error('A sessão atingiu o limite máximo de 15 participantes.');
    }
    const nextParticipants = [...sessionData.participantIds, currentUser.uid];
    const batch = writeBatch(db);
    batch.update(sessionRef, {
      participantIds: nextParticipants,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'matchSessions', sessionId, 'participants', currentUser.uid), {
      uid: currentUser.uid,
      displayName: (currentUser.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
      photoURL: sanitizePhotoUrl(currentUser.photoURL),
      streamingIds: sanitizeIntArray(currentUser.streamingIds, 25),
      selectedListId,
      selectedListName: selectedListName.slice(0, 60),
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      if (sessionData.creatorId && sessionData.creatorId !== currentUser.uid) {
        const roomCode = sessionData.code || code;
        await createNotification({
          recipientUid: sessionData.creatorId,
          actor: currentUser,
          type: 'match_join',
          title: `${currentUser.displayName} entrou na sala ${roomCode}`,
          body: 'As listas do grupo foram atualizadas para o Match.',
          targetType: 'match',
          targetId: roomCode,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `matchSessions/${sessionId}`);
    }
    sessionData = { ...sessionData, participantIds: nextParticipants };
  } else {
    // Ensure participant metadata doc exists
    const partRef = doc(db, 'matchSessions', sessionId, 'participants', currentUser.uid);
    const partSnap = await getDoc(partRef);
    if (!partSnap.exists()) {
      await setDoc(partRef, {
        uid: currentUser.uid,
        displayName: (currentUser.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
        photoURL: sanitizePhotoUrl(currentUser.photoURL),
        streamingIds: sanitizeIntArray(currentUser.streamingIds, 25),
        selectedListId,
        selectedListName: selectedListName.slice(0, 60),
        joinedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(partRef, {
        selectedListId,
        selectedListName: selectedListName.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    }
  }

  await syncSessionPool(
    sessionId,
    sessionData,
    currentUser,
    mySelectedList,
    selectedListId,
    selectedListName
  );

  return sessionId;
}

export interface SyncPoolResult {
  addedOrUpdatedCount: number;
  myRawCount: number;
  myEligibleCount: number;
  friendSharedCount: number;
  friendEligibleCount: number;
  totalCandidatesInRoom: number;
}

export async function resetSessionFilters(sessionId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'matchSessions', sessionId), {
      mediaTypeFilter: 'all',
      minRating: 0,
      maxRuntime: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matchSessions/${sessionId}`);
  }
}

export async function setParticipantMatchList(
  sessionId: string,
  uid: string,
  listId: string,
  listName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'matchSessions', sessionId, 'participants', uid), {
      selectedListId: listId,
      selectedListName: listName.slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `matchSessions/${sessionId}/participants/${uid}`
    );
  }
}

export async function syncSessionPool(
  sessionId: string,
  sessionData: {
    participantIds: string[];
    mediaTypeFilter: MediaTypeFilter;
    minRating: number;
    maxRuntime: number;
  },
  currentUser: UserProfile,
  myWantToWatch: UserMediaItem[],
  selectedListId?: string,
  selectedListName?: string
): Promise<SyncPoolResult> {
  // Ensure participant metadata doc exists
  const partRef = doc(db, 'matchSessions', sessionId, 'participants', currentUser.uid);
  try {
    const partSnap = await getDoc(partRef);
    if (!partSnap.exists()) {
      await setDoc(partRef, {
        uid: currentUser.uid,
        displayName: (currentUser.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
        photoURL: sanitizePhotoUrl(currentUser.photoURL),
        streamingIds: sanitizeIntArray(currentUser.streamingIds, 25),
        selectedListId,
        selectedListName: selectedListName?.slice(0, 60),
        joinedAt: serverTimestamp(),
      });
    } else if (selectedListId) {
      await updateDoc(partRef, {
        selectedListId,
        selectedListName: selectedListName?.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `matchSessions/${sessionId}/participants/${currentUser.uid}`
    );
  }

  // Build desired candidates from currentUser's wantToWatch + all participants' sharedWantToWatch visible to currentUser
  const desiredMap = new Map<
    string,
    {
      media: MediaItem;
      addedByUids: string[];
      addedByNames: string[];
    }
  >();

  let myEligibleCount = 0;
  let friendSharedCount = 0;
  let friendEligibleCount = 0;

  const addDesired = (media: MediaItem, uid: string, name: string): boolean => {
    if (!media.itemKey || !/^(movie|tv)_[0-9]+$/.test(media.itemKey)) return false;
    if (!passesSessionFilter(media, sessionData)) return false;
    const cleanName = safeName(name);
    const existing = desiredMap.get(media.itemKey);
    if (existing) {
      if (!existing.addedByUids.includes(uid) && existing.addedByUids.length < 15) {
        existing.addedByUids.push(uid);
        existing.addedByNames.push(cleanName);
      }
    } else {
      desiredMap.set(media.itemKey, {
        media,
        addedByUids: [uid],
        addedByNames: [cleanName],
      });
    }
    return true;
  };

  for (const item of myWantToWatch) {
    if (addDesired(item, currentUser.uid, currentUser.displayName)) {
      myEligibleCount++;
    }
  }

  const participantSet = new Set(sessionData.participantIds);
  if (participantSet.size > 1) {
    try {
      const participantSnap = await getDocs(
        collection(db, 'matchSessions', sessionId, 'participants')
      );
      const selectedListByUid = new Map<string, string>();
      participantSnap.forEach((d) => {
        const part = d.data() as MatchParticipant;
        if (part.selectedListId) selectedListByUid.set(d.id, part.selectedListId);
      });

      const sharedSnap = await getDocs(
        query(
          collection(db, 'sharedWantToWatch'),
          where('allowedViewerIds', 'array-contains', currentUser.uid)
        )
      );
      sharedSnap.forEach((d) => {
        const data = d.data() as MediaItem & {
          ownerId: string;
          ownerName: string;
          listIds?: string[];
        };
        if (data.ownerId !== currentUser.uid && participantSet.has(data.ownerId)) {
          const friendListId = selectedListByUid.get(data.ownerId);
          const itemListIds = Array.isArray(data.listIds) ? data.listIds : [DEFAULT_LIST_ID];
          if (friendListId && !itemListIds.includes(friendListId)) return;
          friendSharedCount++;
          if (addDesired(data, data.ownerId, data.ownerName || 'Amigo')) {
            friendEligibleCount++;
          }
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'sharedWantToWatch');
    }
  }

  let existingCandsSnap;
  try {
    existingCandsSnap = await getDocs(
      collection(db, 'matchSessions', sessionId, 'candidates')
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `matchSessions/${sessionId}/candidates`);
  }

  const existingCands = new Map<string, MatchCandidate>();
  existingCandsSnap.forEach((d) => existingCands.set(d.id, d.data() as MatchCandidate));

  if (desiredMap.size === 0) {
    return {
      addedOrUpdatedCount: 0,
      myRawCount: myWantToWatch.length,
      myEligibleCount,
      friendSharedCount,
      friendEligibleCount,
      totalCandidatesInRoom: existingCands.size,
    };
  }

  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  let addedOrUpdatedCount = 0;
  let newCandidatesCount = 0;

  for (const [itemKey, desired] of Array.from(desiredMap.entries()).slice(0, 180)) {
    const existingCand = existingCands.get(itemKey);
    const candRef = doc(db, 'matchSessions', sessionId, 'candidates', itemKey);

    if (existingCand) {
      const nextUids = [...existingCand.addedByUids];
      const nextNames = [...existingCand.addedByNames];
      let changed = false;
      desired.addedByUids.forEach((uid, idx) => {
        if (!nextUids.includes(uid) && nextUids.length < 15) {
          nextUids.push(uid);
          nextNames.push(desired.addedByNames[idx] || 'Cinéfilo');
          changed = true;
        }
      });
      if (changed) {
        ops.push((b) =>
          b.update(candRef, {
            addedByUids: nextUids.slice(0, 15),
            addedByNames: nextNames.slice(0, 15),
          })
        );
        addedOrUpdatedCount++;
      }
    } else {
      ops.push((b) =>
        b.set(candRef, {
          itemKey,
          ...sanitizeCandidateFields(desired.media),
          addedByUids: desired.addedByUids.slice(0, 15),
          addedByNames: desired.addedByNames.slice(0, 15),
          createdAt: serverTimestamp(),
        })
      );
      addedOrUpdatedCount++;
      newCandidatesCount++;
    }
  }

  const CHUNK_SIZE = 150;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const apply of ops.slice(i, i + CHUNK_SIZE)) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `matchSessions/${sessionId}/candidates`);
    }
  }

  return {
    addedOrUpdatedCount,
    myRawCount: myWantToWatch.length,
    myEligibleCount,
    friendSharedCount,
    friendEligibleCount,
    totalCandidatesInRoom: existingCands.size + newCandidatesCount,
  };
}

export const syncMyItemsIntoSession = syncSessionPool;

export async function recordMatchSwipe(
  sessionId: string,
  uid: string,
  itemKey: string,
  decision: 'accept' | 'reject'
): Promise<void> {
  const swipeId = `${itemKey}__${uid}`;
  const path = `matchSessions/${sessionId}/swipes/${swipeId}`;
  try {
    await setDoc(doc(db, 'matchSessions', sessionId, 'swipes', swipeId), {
      uid,
      itemKey,
      decision,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateSessionMatchStatus(
  sessionId: string,
  status: 'active' | 'matched' | 'closed',
  matchedItemKey?: string,
  matchedTitle?: string,
  notifyContext?: {
    actor: Pick<UserProfile, 'uid' | 'displayName' | 'handle'>;
    participantIds: string[];
    code: string;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (matchedItemKey) payload.matchedItemKey = matchedItemKey;
  if (matchedTitle) payload.matchedTitle = matchedTitle.slice(0, 240);

  try {
    await updateDoc(doc(db, 'matchSessions', sessionId), payload);
    if (status === 'matched' && matchedTitle && notifyContext) {
      await Promise.all(
        notifyContext.participantIds
          .filter((pid) => pid !== notifyContext.actor.uid)
          .slice(0, 14)
          .map((pid) =>
            createNotification({
              recipientUid: pid,
              actor: notifyContext.actor,
              type: 'match_found',
              title: `Match na sala ${notifyContext.code}!`,
              body: `O grupo escolheu "${matchedTitle}".`,
              targetType: 'match',
              targetId: notifyContext.code,
            })
          )
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matchSessions/${sessionId}`);
  }
}
