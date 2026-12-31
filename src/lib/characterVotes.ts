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
import type { CharacterVote, CharacterVoteType, PersonCredit } from '../types';

export function buildCharacterVoteScopeKey(
  itemKey: string,
  seasonNumber?: number,
  episodeNumber?: number
): string {
  if (
    seasonNumber !== undefined &&
    episodeNumber !== undefined &&
    Number.isInteger(seasonNumber) &&
    Number.isInteger(episodeNumber) &&
    seasonNumber >= 0 &&
    episodeNumber >= 0
  ) {
    return `${itemKey}_s${seasonNumber}_e${episodeNumber}`;
  }
  return `${itemKey}_main`;
}

export function subscribeCharacterVotes(
  scopeKey: string,
  onData: (votes: CharacterVote[]) => void
): () => void {
  const q = query(collection(db, 'characterVotes'), where('scopeKey', '==', scopeKey));
  return onSnapshot(
    q,
    (snap) => {
      const rows: CharacterVote[] = [];
      snap.forEach((docSnap) => {
        rows.push(docSnap.data() as CharacterVote);
      });
      onData(rows);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'characterVotes');
    }
  );
}

export async function toggleCharacterVote(params: {
  uid: string;
  itemKey: string;
  scopeKey: string;
  voteType: CharacterVoteType;
  person: PersonCredit;
  currentVotedPersonId?: number | null;
}): Promise<void> {
  const { uid, itemKey, scopeKey, voteType, person, currentVotedPersonId } = params;
  const voteId = `${scopeKey}__${voteType}__${uid}`;
  const ref = doc(db, 'characterVotes', voteId);

  try {
    if (currentVotedPersonId === person.id) {
      await deleteDoc(ref);
      return;
    }

    const personName = (person.name || '').trim().slice(0, 120) || 'Ator/Atriz';
    const characterName = (person.role || '').trim().slice(0, 120) || personName;
    const profilePath = (person.profilePath || '').slice(0, 200);

    await setDoc(ref, {
      scopeKey,
      itemKey,
      voteType,
      personId: Math.max(1, Math.trunc(person.id)),
      personName,
      characterName,
      ...(profilePath ? { profilePath } : {}),
      uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `characterVotes/${voteId}`);
  }
}
