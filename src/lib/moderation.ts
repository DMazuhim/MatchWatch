import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { ReportReason, ReportTargetType } from '../types';

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam ou propaganda',
  spoiler: 'Spoiler sem aviso',
  offense: 'Ofensa ou discurso de ódio',
  inappropriate: 'Imagem ou conteúdo impróprio',
  other: 'Outro motivo',
};

export async function submitReport(params: {
  reporterUid: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorUid?: string;
  reason: ReportReason;
  details?: string;
}): Promise<void> {
  const id = `rep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      reporterUid: params.reporterUid,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      ...(params.targetAuthorUid ? { targetAuthorUid: params.targetAuthorUid } : {}),
      reason: params.reason,
      ...(params.details?.trim() ? { details: params.details.trim().slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

export async function toggleBlockedUser(
  uid: string,
  currentBlocked: string[],
  targetUid: string
): Promise<string[]> {
  if (!targetUid || targetUid === uid) return currentBlocked;
  const exists = currentBlocked.includes(targetUid);
  const next = exists
    ? currentBlocked.filter((id) => id !== targetUid)
    : Array.from(new Set([...currentBlocked, targetUid])).slice(0, 100);
  try {
    await updateDoc(doc(db, 'users', uid), {
      blockedUids: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    return currentBlocked;
  }
}
