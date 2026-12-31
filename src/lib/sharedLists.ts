import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { SharedListItem, SharedListSnapshot, UserList, UserMediaItem, UserProfile } from '../types';

export function buildSharedListId(uid: string, listId: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  const safeList = listId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return `sh_${safeUid}_${safeList}`;
}

export async function publishSharedList(params: {
  profile: UserProfile;
  list: UserList;
  items: UserMediaItem[];
}): Promise<{ shareId: string; url: string }> {
  const shareId = buildSharedListId(params.profile.uid, params.list.id);
  const compactItems: SharedListItem[] = params.items.slice(0, 50).map((item) => ({
    itemKey: item.itemKey,
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    title: (item.title || '').slice(0, 240),
    posterPath: (item.posterPath || '').slice(0, 200),
    releaseDate: (item.releaseDate || '').slice(0, 20),
    voteAverage: Number((item.voteAverage || 0).toFixed(1)),
  }));

  const ref = doc(db, 'sharedLists', shareId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          ownerName: (params.profile.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
          ownerHandle: params.profile.handle,
          name: params.list.name.trim().slice(0, 60),
          items: compactItems,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(ref, {
        id: shareId,
        ownerId: params.profile.uid,
        ownerName: (params.profile.displayName || '').trim().slice(0, 80) || 'Cinéfilo',
        ownerHandle: params.profile.handle,
        name: params.list.name.trim().slice(0, 60),
        items: compactItems,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const url = `${window.location.origin}${window.location.pathname}?list=${shareId}`;
    return { shareId, url };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sharedLists/${shareId}`);
    throw err;
  }
}

export async function fetchSharedList(shareId: string): Promise<SharedListSnapshot | null> {
  if (!shareId || !/^[a-zA-Z0-9_-]{3,128}$/.test(shareId)) return null;
  try {
    const snap = await getDoc(doc(db, 'sharedLists', shareId));
    return snap.exists() ? (snap.data() as SharedListSnapshot) : null;
  } catch {
    return null;
  }
}

export async function deleteSharedList(shareId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sharedLists', shareId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sharedLists/${shareId}`);
  }
}
