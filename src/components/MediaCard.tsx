import React from 'react';
import { Bookmark, BookmarkCheck, Check, Eye, Film, Star, Tv } from 'lucide-react';
import { formatRuntime, getTmdbImageUrl } from '../lib/tmdbClient';
import { formatStarScore } from './StarRatingPicker';
import { ListPickerMenu } from './ListPickerMenu';
import type { MediaItem, UserList, UserMediaItem, WatchProvider } from '../types';

interface MediaCardProps {
  item: MediaItem;
  userItem?: UserMediaItem;
  userStreamingIds: number[];
  allProviders: WatchProvider[];
  lists?: UserList[];
  variant?: 'default' | 'watched';
  onOpenDetail: (item: MediaItem) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onToggleList?: (item: MediaItem, listId: string) => Promise<void>;
  onToggleWatched: (item: MediaItem) => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  userItem,
  userStreamingIds,
  allProviders,
  lists = [],
  variant = 'default',
  onOpenDetail,
  onToggleWantToWatch,
  onToggleList,
  onToggleWatched,
}) => {
  const inWantToWatch = Boolean(userItem?.listIds.includes('quero_assistir'));
  const isWatched = Boolean(userItem?.watched);
  const inAnyList = (userItem?.listIds.length || 0) > 0;
  const userRating = userItem?.userRating || 0;

  const posterUrl = getTmdbImageUrl(item.posterPath, 'w500');
  const releaseYear = item.releaseDate ? item.releaseDate.slice(0, 4) : '';
  const runtimeLabel = formatRuntime(
    item.runtime,
    item.mediaType,
    item.numberOfSeasons
  );

  const resolvedProviders: WatchProvider[] =
    item.providers && item.providers.length > 0
      ? item.providers
      : (item.providerIds || [])
          .map((pid) => allProviders.find((p) => p.id === pid))
          .filter((p): p is WatchProvider => Boolean(p));

  const primaryProvider = resolvedProviders[0];
  const ownedProvider = resolvedProviders.find((p) => userStreamingIds.includes(p.id));
  const displayProvider = ownedProvider || primaryProvider;

  // Build single crisp context line for discovery/list cards
  const yearAndDuration = [releaseYear, runtimeLabel !== '—' ? runtimeLabel : '']
    .filter(Boolean)
    .join(' · ');

  const isWatchedView = variant === 'watched';

  return (
    <article className="group flex flex-col bg-transparent transition-opacity">
      {/* Clean Poster Area — zero stacked badges on the image */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenDetail(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(item);
          }
        }}
        className="relative aspect-[2/3] w-full rounded-xl bg-[#151821] overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
      >
        {posterUrl ? (
          <img
            src={posterUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-[#151821] text-zinc-500">
            {item.mediaType === 'tv' ? (
              <Tv className="w-7 h-7" />
            ) : (
              <Film className="w-7 h-7" />
            )}
            <span className="text-xs text-center font-medium text-zinc-400 line-clamp-2">
              {item.title}
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="pt-2.5 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <h3
            onClick={() => onOpenDetail(item)}
            className="text-sm font-semibold text-zinc-100 leading-snug line-clamp-1 cursor-pointer hover:text-rose-400 transition-colors"
          >
            {item.title}
          </h3>

          {isWatchedView ? (
            <>
              {/* Watched View: personal rating separated cleanly from release/duration */}
              <div className="flex items-center justify-between gap-2 text-xs">
                {userRating > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-zinc-100 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400/90 text-amber-400/90 shrink-0" />
                    <span>{formatStarScore(userRating)}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenDetail(item)}
                    className="text-xs text-rose-400 hover:text-rose-300 font-medium"
                  >
                    Avaliar
                  </button>
                )}

                {item.voteAverage > 0 && (
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    TMDB {item.voteAverage.toFixed(1)}
                  </span>
                )}
              </div>

              <p className="text-xs text-zinc-400 tabular-nums line-clamp-1">
                {yearAndDuration || (item.mediaType === 'tv' ? 'Série' : 'Filme')}
                {item.mediaType === 'tv' &&
                userItem?.watchedEpisodesCount &&
                userItem.watchedEpisodesCount > 0
                  ? ` · ${userItem.watchedEpisodesCount} ep.`
                  : ''}
              </p>
            </>
          ) : (
            <>
              {/* Explore / My Lists: year · duration + 1 quiet context line */}
              <p className="text-xs text-zinc-400 tabular-nums line-clamp-1">
                {yearAndDuration || (item.mediaType === 'tv' ? 'Série' : 'Filme')}
              </p>

              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 min-h-[18px]">
                {displayProvider ? (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {displayProvider.logoPath && (
                      <img
                        src={getTmdbImageUrl(displayProvider.logoPath, 'w185')}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-3.5 h-3.5 rounded-[3px] object-cover shrink-0"
                      />
                    )}
                    <span className="truncate">
                      {ownedProvider ? ownedProvider.name : displayProvider.name}
                    </span>
                  </span>
                ) : (
                  <span className="truncate text-zinc-500">
                    {item.mediaType === 'tv' ? 'Série' : 'Filme'}
                  </span>
                )}

                {item.voteAverage > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-zinc-300 tabular-nums shrink-0">
                    <Star className="w-3 h-3 fill-amber-400/90 text-amber-400/90" />
                    {item.voteAverage.toFixed(1)}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Minimal Action Row — no nested boxes, single accent color */}
        {isWatchedView ? (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              className="min-h-[36px] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
            >
              Ver detalhes
            </button>
            <button
              type="button"
              onClick={() => onToggleWatched(item)}
              title="Desmarcar como assistido"
              className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-200 inline-flex items-center gap-1 transition-colors"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>Assistido</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/[0.06]">
            {onToggleList && lists.length > 0 ? (
              <ListPickerMenu
                item={item}
                lists={lists}
                userItem={userItem}
                onToggleList={onToggleList}
              />
            ) : (
              <button
                type="button"
                onClick={() => onToggleWantToWatch(item)}
                className="min-h-[38px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border border-transparent bg-[#151821] text-zinc-300 hover:bg-[#1E222E] hover:text-white transition-colors whitespace-nowrap"
              >
                <Bookmark className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Adicionar à lista</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleWatched(item)}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                isWatched
                  ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                  : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E] hover:text-white'
              }`}
            >
              {isWatched ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{isWatched ? 'Visto' : 'Assisti'}</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
};
