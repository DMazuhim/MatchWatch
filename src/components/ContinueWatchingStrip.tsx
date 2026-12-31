import React, { useEffect, useMemo, useState } from 'react';
import { Check, Film, Loader2, PlayCircle } from 'lucide-react';
import { fetchMediaDetails, formatDateBR, getTmdbImageUrl } from '../lib/tmdbClient';
import { markTvProgressUpTo, toggleEpisodeWatched } from '../lib/userActions';
import type { MediaFullDetails, MediaItem, UserMediaItem } from '../types';

interface ContinueWatchingStripProps {
  uid: string;
  mediaItems: UserMediaItem[];
  onOpenDetail: (
    item: MediaItem,
    options?: { initialTab?: 'seasons'; initialSeasonNumber?: number }
  ) => void;
}

interface NextEpTarget {
  season: number | null;
  episode: number | null;
  totalWatched: number;
  totalEpisodes: number;
  nextAirDate?: string;
  isEstimatedFromCount: boolean;
}

const detailsCache = new Map<string, MediaFullDetails | null>();

function pad2(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
}

function getWatchedSeasonEntries(item: UserMediaItem): Array<[number, number[]]> {
  const map = item.watchedEpisodes;
  if (!map || typeof map !== 'object') return [];
  return Object.entries(map)
    .map(([k, eps]) => [Number(k), Array.isArray(eps) ? eps : []] as [number, number[]])
    .filter(([sNum, eps]) => Number.isFinite(sNum) && sNum > 0 && eps.length > 0)
    .sort((a, b) => a[0] - b[0]);
}

function computeNextEpisode(
  item: UserMediaItem,
  details?: MediaFullDetails | null
): NextEpTarget | null {
  if (item.nextEpisodeToAirLabel === '__COMPLETED__') return null;

  const entries = getWatchedSeasonEntries(item);
  const countFromField = item.watchedEpisodesCount || 0;
  const hasEpisodeMap = entries.length > 0;

  if (!hasEpisodeMap && countFromField <= 0) return null;

  const today = new Date().toISOString().slice(0, 10);
  const totalWatched = hasEpisodeMap
    ? entries.reduce((acc, [, eps]) => acc + eps.length, 0)
    : countFromField;

  if (hasEpisodeMap) {
    const [lastSeasonNum, lastSeasonEps] = entries[entries.length - 1];
    const maxEpInLastSeason = Math.max(...lastSeasonEps);

    if (!details) {
      return {
        season: lastSeasonNum,
        episode: maxEpInLastSeason + 1,
        totalWatched,
        totalEpisodes: 0,
        nextAirDate: item.nextEpisodeToAirDate,
        isEstimatedFromCount: false,
      };
    }

    const regularSeasons = (details.seasons || [])
      .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0)
      .sort((a, b) => a.seasonNumber - b.seasonNumber);

    if (regularSeasons.length === 0) return null;

    const airedTotalEpisodes = regularSeasons.reduce((acc, s) => {
      if (s.airDate && s.airDate > today) return acc;
      return acc + s.episodeCount;
    }, 0);

    if (
      details.numberOfEpisodes &&
      details.numberOfEpisodes > 0 &&
      totalWatched >= details.numberOfEpisodes
    ) {
      return null;
    }
    if (airedTotalEpisodes > 0 && totalWatched >= airedTotalEpisodes) {
      return null;
    }

    const currentSeason = regularSeasons.find((s) => s.seasonNumber === lastSeasonNum);
    if (currentSeason && maxEpInLastSeason < currentSeason.episodeCount) {
      return {
        season: lastSeasonNum,
        episode: maxEpInLastSeason + 1,
        totalWatched,
        totalEpisodes: details.numberOfEpisodes || airedTotalEpisodes,
        nextAirDate: details.nextEpisodeToAir?.airDate || item.nextEpisodeToAirDate,
        isEstimatedFromCount: false,
      };
    }

    const nextSeason = regularSeasons.find(
      (s) => s.seasonNumber > lastSeasonNum && (!s.airDate || s.airDate <= today)
    );
    if (nextSeason) {
      return {
        season: nextSeason.seasonNumber,
        episode: 1,
        totalWatched,
        totalEpisodes: details.numberOfEpisodes || airedTotalEpisodes,
        nextAirDate: details.nextEpisodeToAir?.airDate || item.nextEpisodeToAirDate,
        isEstimatedFromCount: false,
      };
    }

    return null;
  }

  // Fallback for series tracked only via watchedEpisodesCount (e.g. TV Time imports)
  if (!details) {
    return {
      season: null,
      episode: null,
      totalWatched,
      totalEpisodes: 0,
      nextAirDate: item.nextEpisodeToAirDate,
      isEstimatedFromCount: true,
    };
  }

  const regularSeasons = (details.seasons || [])
    .filter((s) => s.seasonNumber > 0 && s.episodeCount > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  if (regularSeasons.length === 0) return null;

  const airedSeasons = regularSeasons.filter((s) => !s.airDate || s.airDate <= today);
  const airedTotalEpisodes = airedSeasons.reduce((acc, s) => acc + s.episodeCount, 0);

  if (
    details.numberOfEpisodes &&
    details.numberOfEpisodes > 0 &&
    totalWatched >= details.numberOfEpisodes
  ) {
    return null;
  }
  if (airedTotalEpisodes > 0 && totalWatched >= airedTotalEpisodes) {
    return null;
  }

  let remaining = totalWatched;
  for (const s of airedSeasons) {
    if (remaining < s.episodeCount) {
      return {
        season: s.seasonNumber,
        episode: remaining + 1,
        totalWatched,
        totalEpisodes: details.numberOfEpisodes || airedTotalEpisodes,
        nextAirDate: details.nextEpisodeToAir?.airDate || item.nextEpisodeToAirDate,
        isEstimatedFromCount: true,
      };
    }
    remaining -= s.episodeCount;
  }

  return null;
}

export const ContinueWatchingStrip: React.FC<ContinueWatchingStripProps> = ({
  uid,
  mediaItems,
  onOpenDetail,
}) => {
  const [detailsMap, setDetailsMap] = useState<Record<string, MediaFullDetails | null>>(() => {
    const init: Record<string, MediaFullDetails | null> = {};
    detailsCache.forEach((val, key) => {
      init[key] = val;
    });
    return init;
  });
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const candidates = useMemo(
    () =>
      mediaItems
        .filter((item) => {
          if (item.mediaType !== 'tv') return false;
          if (item.nextEpisodeToAirLabel === '__COMPLETED__') return false;
          return getWatchedSeasonEntries(item).length > 0 || (item.watchedEpisodesCount || 0) > 0;
        })
        .sort((a, b) => {
          // Prioritize shows with explicit episode maps and recent watch timestamps
          const aHasMap = getWatchedSeasonEntries(a).length > 0 ? 1 : 0;
          const bHasMap = getWatchedSeasonEntries(b).length > 0 ? 1 : 0;
          if (aHasMap !== bHasMap) return bHasMap - aHasMap;
          const aTime = a.watchedAt?.seconds || 0;
          const bTime = b.watchedAt?.seconds || 0;
          if (aTime !== bTime) return bTime - aTime;
          return (b.watchedEpisodesCount || 0) - (a.watchedEpisodesCount || 0);
        })
        .slice(0, 24),
    [mediaItems]
  );

  useEffect(() => {
    const missing = candidates.filter((c) => !detailsCache.has(c.itemKey));
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      const BATCH = 6;
      for (let i = 0; i < missing.length; i += BATCH) {
        if (cancelled) return;
        const slice = missing.slice(i, i + BATCH);
        const pairs = await Promise.all(
          slice.map(async (show) => {
            try {
              const full = await fetchMediaDetails('tv', show.tmdbId);
              detailsCache.set(show.itemKey, full);
              return [show.itemKey, full] as const;
            } catch {
              detailsCache.set(show.itemKey, null);
              return [show.itemKey, null] as const;
            }
          })
        );
        if (cancelled) return;
        setDetailsMap((prev) => {
          const next = { ...prev };
          for (const [k, v] of pairs) next[k] = v;
          return next;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [candidates]);

  const queue = useMemo(() => {
    const out: Array<{ show: UserMediaItem; next: NextEpTarget }> = [];
    for (const show of candidates) {
      const details = detailsMap[show.itemKey];
      const next = computeNextEpisode(show, details);
      if (next) out.push({ show, next });
      if (out.length >= 12) break;
    }
    return out;
  }, [candidates, detailsMap]);

  if (queue.length === 0) return null;

  const handleQuickMarkNext = async (
    e: React.MouseEvent,
    show: UserMediaItem,
    next: NextEpTarget
  ) => {
    e.stopPropagation();
    if (busyKey || next.season === null || next.episode === null) return;
    setBusyKey(show.itemKey);
    try {
      const details = detailsMap[show.itemKey];
      if (next.isEstimatedFromCount && details?.seasons) {
        await markTvProgressUpTo(
          uid,
          show,
          show,
          details.seasons,
          next.season,
          next.episode
        );
      } else {
        await toggleEpisodeWatched(uid, show, show, next.season, next.episode, true);
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-3 pb-4 border-b border-white/[0.06]">
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <PlayCircle className="w-4 h-4 text-rose-400 shrink-0" />
        <span>Continuar assistindo</span>
        <span className="text-xs font-normal text-zinc-500 tabular-nums">
          {queue.length}
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
        {queue.map(({ show, next }) => {
          const poster = getTmdbImageUrl(show.posterPath, 'w185');
          const hasExactCode = next.season !== null && next.episode !== null;
          const codeLabel = hasExactCode
            ? `S${pad2(next.season!)} EP${pad2(next.episode!)}`
            : 'Próximo episódio';
          const isBusy = busyKey === show.itemKey;

          return (
            <div
              key={show.itemKey}
              onClick={() =>
                onOpenDetail(show, {
                  initialTab: 'seasons',
                  initialSeasonNumber: next.season ?? undefined,
                })
              }
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenDetail(show, {
                    initialTab: 'seasons',
                    initialSeasonNumber: next.season ?? undefined,
                  });
                }
              }}
              className="group shrink-0 w-64 rounded-2xl bg-[#13151C] hover:bg-[#1A1D26] p-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer"
            >
              {poster ? (
                <img
                  src={poster}
                  alt={show.title}
                  referrerPolicy="no-referrer"
                  className="w-12 aspect-[2/3] rounded-lg object-cover shrink-0 bg-zinc-900"
                />
              ) : (
                <div className="w-12 aspect-[2/3] rounded-lg bg-zinc-900 flex items-center justify-center shrink-0">
                  <Film className="w-4 h-4 text-zinc-600" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-semibold text-white line-clamp-1 group-hover:text-rose-400 transition-colors">
                  {show.title}
                </div>
                <div className="text-xs font-medium text-rose-400 tabular-nums">
                  {codeLabel}
                </div>
                <div className="text-[11px] text-zinc-400 tabular-nums truncate">
                  {next.totalWatched}
                  {next.totalEpisodes > 0 ? `/${next.totalEpisodes}` : ''} eps vistos
                  {next.nextAirDate ? ` · Estreia ${formatDateBR(next.nextAirDate)}` : ''}
                </div>
              </div>

              {hasExactCode && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={(e) => handleQuickMarkNext(e, show, next)}
                  title={`Marcar ${codeLabel} como visto`}
                  aria-label={`Marcar ${show.title} ${codeLabel} como visto`}
                  className="w-9 h-9 rounded-xl bg-[#1F2330] hover:bg-rose-600 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
