import React, { useState } from 'react';
import { EyeOff, Film, Loader2, Send, UserCheck, Users, X } from 'lucide-react';
import { createRecommendation } from '../lib/recommendations';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import type {
  MediaItem,
  PublicProfile,
  RecommendationAudience,
  UserProfile,
} from '../types';

interface RecommendModalProps {
  profile: UserProfile;
  item: MediaItem;
  acceptedFriendProfiles: PublicProfile[];
  acceptedFriendUids: string[];
  onClose: () => void;
  onSent?: () => void;
}

export const RecommendModal: React.FC<RecommendModalProps> = ({
  profile,
  item,
  acceptedFriendProfiles,
  acceptedFriendUids,
  onClose,
  onSent,
}) => {
  const [audienceType, setAudienceType] = useState<RecommendationAudience>('all_friends');
  const [recipientUid, setRecipientUid] = useState<string>(
    acceptedFriendProfiles[0]?.uid || ''
  );
  const [note, setNote] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const posterUrl = getTmdbImageUrl(item.posterPath, 'w185');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (audienceType === 'direct' && !recipientUid) {
      setError('Escolha um amigo para enviar.');
      return;
    }

    setBusy(true);
    try {
      const recipient =
        audienceType === 'direct'
          ? acceptedFriendProfiles.find((f) => f.uid === recipientUid)
          : undefined;

      await createRecommendation({
        profile,
        item,
        audienceType,
        recipient,
        acceptedFriendUids,
        note,
        spoiler,
      });
      onSent?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao publicar indicação.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-md rounded-t-3xl md:rounded-3xl bg-[#13151C] border-t md:border border-zinc-800 shadow-2xl p-5 space-y-4"
      >
        <div className="md:hidden -mt-2 pb-1">
          <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto" />
        </div>

        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold text-white">Indicar para amigos</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar indicação"
            className="min-h-[38px] min-w-[38px] rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Media preview */}
        <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-2.5 flex items-center gap-3">
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-11 aspect-[2/3] rounded-lg object-cover shrink-0"
            />
          ) : (
            <div className="w-11 aspect-[2/3] rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
              <Film className="w-4 h-4 text-zinc-500" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white line-clamp-1">{item.title}</div>
            <div className="text-[11px] font-mono text-zinc-400">
              {item.mediaType === 'tv' ? 'Série' : 'Filme'}
              {item.releaseDate ? ` · ${item.releaseDate.slice(0, 4)}` : ''}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Audience selector */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-400 block">Para quem?</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAudienceType('all_friends')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  audienceType === 'all_friends'
                    ? 'bg-rose-600/20 border-rose-500 text-white'
                    : 'bg-[#1B1E28] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Todos os amigos</span>
              </button>
              <button
                type="button"
                disabled={acceptedFriendProfiles.length === 0}
                onClick={() => setAudienceType('direct')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                  audienceType === 'direct'
                    ? 'bg-rose-600/20 border-rose-500 text-white'
                    : 'bg-[#1B1E28] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>Amigo específico</span>
              </button>
            </div>

            {audienceType === 'direct' && acceptedFriendProfiles.length > 0 && (
              <select
                value={recipientUid}
                onChange={(e) => setRecipientUid(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#1B1E28] border border-zinc-700 text-xs text-white"
              >
                {acceptedFriendProfiles.map((fp) => (
                  <option key={fp.uid} value={fp.uid}>
                    {fp.displayName} (@{fp.handle})
                  </option>
                ))}
              </select>
            )}

            {acceptedFriendProfiles.length === 0 && (
              <p className="text-[11px] text-zinc-500">
                Você ainda não tem amigos conectados — sua indicação ficará salva no seu Feed
                e visível assim que você adicionar amigos.
              </p>
            )}
          </div>

          {/* Note */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="text-zinc-400">Comentário (opcional)</label>
              <span className="font-mono text-zinc-500">{note.length}/500</span>
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Por que você recomenda esse título?"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1B1E28] border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={spoiler}
              onChange={(e) => setSpoiler(e.target.checked)}
              className="w-4 h-4 accent-rose-600 rounded"
            />
            <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
            <span>Contém spoiler</span>
          </label>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{busy ? 'Publicando...' : 'Publicar indicação'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
