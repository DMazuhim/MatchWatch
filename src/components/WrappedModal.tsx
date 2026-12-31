import React, { useMemo, useState } from 'react';
import { Check, Copy, Film, Star, X } from 'lucide-react';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import { copyToClipboardSafe } from '../lib/watchLinks';
import type { UserMediaItem, UserProfile } from '../types';

interface WrappedModalProps {
  profile: UserProfile;
  mediaItems: UserMediaItem[];
  onClose: () => void;
}

export const WrappedModal: React.FC<WrappedModalProps> = ({
  profile,
  mediaItems,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const currentYear = new Date().getFullYear();

  const stats = useMemo(() => {
    const watched = mediaItems.filter((i) => i.watched);
    const movies = watched.filter((i) => i.mediaType === 'movie');
    const shows = watched.filter((i) => i.mediaType === 'tv');
    let totalMinutes = 0;
    const genreCount = new Map<string, number>();

    for (const item of watched) {
      if (item.mediaType === 'tv') {
        const eps =
          item.watchedEpisodesCount && item.watchedEpisodesCount > 0
            ? item.watchedEpisodesCount
            : 1;
        totalMinutes += (item.runtime || 45) * eps;
      } else {
        totalMinutes += item.runtime || 0;
      }
      for (const g of item.genres || []) {
        genreCount.set(g, (genreCount.get(g) || 0) + 1);
      }
    }

    const topGenres = Array.from(genreCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const rated = watched.filter((i) => (i.userRating || 0) > 0);
    const avgScore =
      rated.length > 0
        ? rated.reduce((sum, i) => sum + (i.userRating || 0), 0) / rated.length / 2
        : 0;

    const topTitles = watched
      .slice()
      .sort((a, b) => (b.userRating || 0) - (a.userRating || 0) || b.voteAverage - a.voteAverage)
      .slice(0, 3);

    return {
      totalCount: watched.length,
      moviesCount: movies.length,
      showsCount: shows.length,
      hours: Math.round(totalMinutes / 60),
      days: (totalMinutes / 60 / 24).toFixed(1),
      topGenres,
      avgScore,
      topTitles,
    };
  }, [mediaItems]);

  const handleCopySummary = async () => {
    const lines = [
      `Meu Resumo ${currentYear} no CineMatch (@${profile.handle}):`,
      `• ${stats.totalCount} obras assistidas (${stats.moviesCount} filmes, ${stats.showsCount} séries)`,
      `• ${stats.hours}h assistidas (~${stats.days} dias)`,
      ...(stats.avgScore > 0 ? [`• Média pessoal: ${stats.avgScore.toFixed(1)}/5`] : []),
      ...(stats.topGenres.length > 0
        ? [`• Gêneros favoritos: ${stats.topGenres.map(([g]) => g).join(', ')}`]
        : []),
    ];
    const ok = await copyToClipboardSafe(lines.join('\n'));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90vh] bg-[#111319] sm:rounded-3xl rounded-t-3xl border border-white/[0.1] overflow-y-auto shadow-2xl"
      >
        <div className="p-5 flex items-center justify-between border-b border-white/[0.06]">
          <div>
            <div className="text-xs font-medium text-rose-400">Resumo {currentYear}</div>
            <h2 className="text-lg font-bold text-white">{profile.displayName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar resumo"
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          <div className="text-center py-4 rounded-2xl bg-[#181B24] space-y-1">
            <div className="text-xs text-zinc-400">Tempo assistido</div>
            <div className="text-4xl font-bold text-white tabular-nums tracking-tight">
              {stats.hours}h
            </div>
            <div className="text-xs text-zinc-400 tabular-nums">
              {stats.days} dias de tela · {stats.totalCount} obras
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-[#181B24]">
              <div className="text-lg font-bold text-white tabular-nums">{stats.moviesCount}</div>
              <div className="text-[11px] text-zinc-400">Filmes</div>
            </div>
            <div className="p-3 rounded-xl bg-[#181B24]">
              <div className="text-lg font-bold text-white tabular-nums">{stats.showsCount}</div>
              <div className="text-[11px] text-zinc-400">Séries</div>
            </div>
            <div className="p-3 rounded-xl bg-[#181B24]">
              <div className="text-lg font-bold text-white tabular-nums inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400/90 text-amber-400/90" />
                {stats.avgScore > 0 ? stats.avgScore.toFixed(1) : '—'}
              </div>
              <div className="text-[11px] text-zinc-400">Média</div>
            </div>
          </div>

          {stats.topGenres.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-zinc-400">Seus gêneros favoritos</h3>
              <div className="space-y-2">
                {stats.topGenres.map(([name, count]) => {
                  const max = stats.topGenres[0][1] || 1;
                  const pct = Math.max(12, Math.round((count / max) * 100));
                  return (
                    <div key={name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-200 font-medium">{name}</span>
                        <span className="text-zinc-500 tabular-nums">{count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1E222E] overflow-hidden">
                        <div className="h-full bg-rose-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {stats.topTitles.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-400">Destaques do seu ano</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {stats.topTitles.map((item) => (
                  <div key={item.itemKey} className="space-y-1">
                    <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#181B24]">
                      {getTmdbImageUrl(item.posterPath, 'w342') ? (
                        <img
                          src={getTmdbImageUrl(item.posterPath, 'w342')}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-zinc-200 line-clamp-1">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopySummary}
            className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Resumo copiado!' : 'Copiar resumo para compartilhar'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
