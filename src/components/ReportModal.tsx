import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { REPORT_REASON_LABELS, submitReport } from '../lib/moderation';
import type { ReportReason, ReportTargetType } from '../types';

interface ReportModalProps {
  reporterUid: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorUid?: string;
  label: string;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  reporterUid,
  targetType,
  targetId,
  targetAuthorUid,
  label,
  onClose,
}) => {
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitReport({
        reporterUid,
        targetType,
        targetId,
        targetAuthorUid,
        reason,
        details,
      });
      setDone(true);
      setTimeout(onClose, 1400);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-[#13151C] sm:rounded-3xl rounded-t-3xl border border-white/[0.08] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Flag className="w-4 h-4 text-rose-400" />
            <span>Denunciar</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[34px] min-w-[34px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <p className="text-sm text-zinc-200 py-4 text-center">
            Denúncia registrada. Obrigado por ajudar a manter a comunidade segura.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-xs text-zinc-400">
              Motivo da denúncia para <strong className="text-zinc-200">{label}</strong>:
            </p>
            <div className="space-y-1.5">
              {(Object.keys(REPORT_REASON_LABELS) as ReportReason[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setReason(key)}
                  className={`w-full min-h-[40px] px-3.5 rounded-xl text-left text-xs font-medium border transition-colors ${
                    reason === key
                      ? 'bg-rose-600/15 border-rose-500/50 text-white'
                      : 'bg-[#1A1D26] border-transparent text-zinc-300 hover:bg-[#232734]'
                  }`}
                >
                  {REPORT_REASON_LABELS[key]}
                </button>
              ))}
            </div>

            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Detalhes opcionais..."
              className="w-full px-3 py-2 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 resize-none"
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Enviando...' : 'Enviar denúncia'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
