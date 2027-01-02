import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Info,
  RefreshCw,
  Star,
  User,
  X,
} from 'lucide-react';
import { fetchSuggestions, getTmdbImageUrl } from '../lib/tmdbClient';
import { ListPickerMenu } from './ListPickerMenu';
import type {
  MediaItem,
  SuggestionItem,
  SuggestionProfileSummary,
  UserList,
  UserMediaItem,
} from '../types';

interface SuggestionsViewProps {
  embedded?: boolean;
  mediaItems: UserMediaItem[];
  lists?: UserList[];
  mediaMap: Map<string, UserMediaItem>;
  userStreamingIds: number[];
  dismissedKeys?: string[];
  onDismiss?: (itemKey: string) => void;
  onOpenDetail: (item: MediaItem) => void;
  onOpenPerson: (personId: number, name: string, profilePath?: string) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onToggleList?: (item: MediaItem, listId: string) => Promise<void>;
  onToggleWatched: (item: MediaItem) => void;
  onGoToExplore: () => void;
}

/** Pick one concise, human reason instead of repeating 3 stacked bullet lines */
function buildShortReason(item: SuggestionItem): string {
  const reasons = item.reasons || [];
  const similar = reasons.find((r) => /porque você viu|parecido/i.test(r));
  if (similar) {
    return similar.replace(/^porque você viu\s+/i, 'Parecido com ');
  }
  const cast = reasons.find((r) => /^com\s+/i.test(r) || /direção/i.test(r));
  if (cast) return cast;
  if (reasons.length > 0) return reasons[0];
  return 'Afinidade com seu histórico';
}

export const SuggestionsView: React.FC<SuggestionsViewProps> = ({
  embedded = false,
  mediaItems,
  lists = [],
  mediaMap,
  userStreamingIds,
  dismissedKeys = [],
  onDismiss,
  onOpenDetail,
  onOpenPerson,
  onToggleWantToWatch,
  onToggleList,
  onToggleWatched,
  onGoToExplore,
}) => {
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'movie' | 'tv'>('movie');
  const [onlyMyStreamings, setOnlyMyStreamings] = useState(false);
  const [items, setItems] = useState<SuggestionItem[]>([]);
  const [summary, setSummary] = useState<SuggestionProfileSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMethod, setShowMethod] = useState(false);
  const requestIdRef = useRef(0);

  const watchedItems = useMemo(
    () => mediaItems.filter((i) => i.watched),
    [mediaItems]
  );

  const watchedItemsForType = useMemo(
    () => watchedItems.filter((item) => item.mediaType === mediaTypeFilter),
    [watchedItems, mediaTypeFilter]
  );

  const excludeKeys = useMemo(
    () => Array.from(new Set([...mediaItems.map((i) => i.itemKey), ...dismissedKeys])),
    [mediaItems, dismissedKeys]
  );

  const dismissedSet = useMemo(() => new Set(dismissedKeys), [dismissedKeys]);
  const visibleItems = useMemo(
    () => items.filter((item) => !dismissedSet.has(item.itemKey)),
    [items, dismissedSet]
  );

  const loadSuggestions = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    if (watchedItemsForType.length === 0) {
      setItems([]);
      setSummary(null);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSuggestions({
        watchedItems: watchedItemsForType,
        excludeKeys,
        mediaTypeFilter,
        streamingIds: userStreamingIds,
        onlyMyStreamings: onlyMyStreamings && userStreamingIds.length > 0,
      });
      if (requestId !== requestIdRef.current) return;
      setItems(data.results || []);
      setSummary(data.profileSummary || null);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Erro ao gerar sugestões.');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [watchedItemsForType, excludeKeys, mediaTypeFilter, onlyMyStreamings, userStreamingIds]);

  useEffect(() => {
    loadSuggestions();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadSuggestions]);

  if (watchedItems.length === 0) {
    return (
      <section className="space-y-6">
        {!embedded && (
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              Sugeridos para você
            </h1>
            <p className="text-sm text-zinc-400">
              Recomendações calculadas com base no seu histórico assistido.
            </p>
          </div>
        )}

        <div className="rounded-2xl bg-[#13151C] p-10 text-center space-y-4">
          <Film className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-white">
              Marque alguns títulos como assistidos primeiro
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Quanto mais filmes e séries você marcar (ou importar do TV Time), melhor
              cruzamos seus gêneros, elenco favorito, duração e notas para sugerir novas obras.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToExplore}
            className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
          >
            Explorar catálogo
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        {embedded ? (
          <p className="text-sm text-zinc-400">
            Recomendações baseadas no que você assistiu e avaliou.
          </p>
        ) : (
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              Sugeridos para você
            </h1>
            <p className="text-sm text-zinc-400">
              Baseado no que você assistiu e avaliou.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={loadSuggestions}
          disabled={loading}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 self-start sm:self-auto transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-white/[0.06]">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#151821]">
          {(
            [
              { id: 'movie', label: 'Filmes' },
              { id: 'tv', label: 'Séries' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMediaTypeFilter(opt.id)}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-medium transition-colors ${
                mediaTypeFilter === opt.id
                  ? 'bg-rose-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {userStreamingIds.length > 0 && (
          <button
            type="button"
            onClick={() => setOnlyMyStreamings((v) => !v)}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium transition-colors ${
              onlyMyStreamings
                ? 'bg-zinc-100 text-zinc-950'
                : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E]'
            }`}
          >
            Só nos meus streamings
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowMethod((v) => !v)}
          className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1 ml-auto"
        >
          <Info className="w-3.5 h-3.5" />
          <span>Como funciona</span>
          {showMethod ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Expandable Taste Profile & Algorithm Explanation */}
      {showMethod && (
        <div className="rounded-2xl bg-[#13151C] p-5 space-y-4 text-xs">
          <div className="space-y-2">
            <div className="text-sm font-semibold text-white">
              Como o match é calculado (0–100)
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-zinc-300">
              {[
                { label: 'Gêneros', pts: '30 pts' },
                { label: 'Elenco e direção', pts: '25 pts' },
                { label: 'Duração', pts: '15 pts' },
                { label: 'Nota média', pts: '15 pts' },
                { label: 'Obras parecidas', pts: '15 pts' },
              ].map((w) => (
                <div key={w.label} className="inline-flex items-baseline gap-1.5">
                  <span className="text-zinc-400">{w.label}</span>
                  <span className="font-semibold text-white tabular-nums">{w.pts}</span>
                </div>
              ))}
            </div>
          </div>

          {summary && (
            <div className="space-y-3 pt-3 border-t border-white/[0.06]">
              <div className="flex flex-wrap gap-5 text-zinc-300">
                <span>
                  Base: <strong className="text-white tabular-nums">{summary.watchedCount}</strong> obras assistidas
                </span>
                {summary.avgRuntime > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-zinc-500" />
                    Média <strong className="text-white tabular-nums">{summary.avgRuntime} min</strong>
                  </span>
                )}
                {summary.avgRating > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-400/90 fill-amber-400/90" />
                    Perfil <strong className="text-white tabular-nums">{summary.avgRating.toFixed(1)}</strong>
                  </span>
                )}
              </div>

              {summary.topGenres.length > 0 && (
                <p className="text-zinc-400">
                  Gêneros mais fortes:{' '}
                  <span className="text-zinc-200">
                    {summary.topGenres.map((g) => g.name).join(' · ')}
                  </span>
                </p>
              )}

              {summary.favoritePeople.length > 0 && (
                <div className="space-y-2">
                  <div className="text-zinc-400">
                    Elenco e direção frequentes (toque para ver a filmografia):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {summary.favoritePeople.map((p) => {
                      const img = getTmdbImageUrl(p.profilePath, 'w185');
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onOpenPerson(p.id, p.name, p.profilePath)}
                          className="flex items-center gap-2 pr-3 pl-1 py-1 rounded-full bg-[#1A1D26] hover:bg-[#232734] transition-colors"
                        >
                          {img ? (
                            <img
                              src={img}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover object-top"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-zinc-700 flex items-center justify-center">
                              <User className="w-3 h-3 text-zinc-300" />
                            </div>
                          )}
                          <span className="text-zinc-200 font-medium">{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Results */}
      {watchedItemsForType.length === 0 ? (
        <div className="rounded-2xl bg-[#13151C] p-8 text-center text-xs text-zinc-400">
          Marque {mediaTypeFilter === 'movie' ? 'filmes' : 'séries'} como assistidos para receber sugestões desse tipo.
        </div>
      ) : loading && visibleItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-2xl bg-[#13151C] p-3.5 flex gap-3.5 animate-pulse">
              <div className="w-24 aspect-[2/3] rounded-xl bg-[#1A1D26] shrink-0" />
              <div className="flex-1 flex flex-col justify-between py-1">
                <div className="space-y-2">
                  <div className="h-4 w-3/4 rounded bg-[#1A1D26]" />
                  <div className="h-3 w-1/2 rounded bg-[#1A1D26]" />
                  <div className="h-3 w-5/6 rounded bg-[#1A1D26]" />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="h-9 rounded-lg bg-[#1A1D26]" />
                  <div className="h-9 rounded-lg bg-[#1A1D26]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#13151C] p-6 text-xs text-rose-300">
          {error}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-[#13151C] p-8 text-center text-xs text-zinc-400">
          Nenhuma sugestão encontrada com os filtros atuais. Tente desativar &ldquo;Só nos meus streamings&rdquo; ou atualizar.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleItems.map((item) => {
            const posterUrl = getTmdbImageUrl(item.posterPath, 'w342');
            const userItem = mediaMap.get(item.itemKey);
            const isWatched = Boolean(userItem?.watched);
            const year = item.releaseDate ? item.releaseDate.slice(0, 4) : '';
            const shortReason = buildShortReason(item);

            return (
              <article
                key={item.itemKey}
                className="group rounded-2xl bg-[#13151C] hover:bg-[#171A23] p-3.5 flex gap-3.5 transition-colors relative"
              >
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="w-24 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 shrink-0"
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
                    <div className="w-full h-full flex items-center justify-center text-zinc-600">
                      <Film className="w-6 h-6" />
                    </div>
                  )}
                </button>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item)}
                        className="text-left block min-w-0 flex-1"
                      >
                        <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-rose-400 transition-colors">
                          {item.title}
                        </h3>
                      </button>
                      {onDismiss && (
                        <button
                          type="button"
                          onClick={() => onDismiss(item.itemKey)}
                          aria-label="Não tenho interesse"
                          title="Não tenho interesse"
                          className="w-7 h-7 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="text-xs text-zinc-400 tabular-nums flex items-center gap-1.5 flex-wrap">
                      <span>{item.mediaType === 'tv' ? 'Série' : 'Filme'}</span>
                      {year && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{year}</span>
                        </>
                      )}
                      {item.runtime > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.runtime} min</span>
                        </>
                      )}
                    </div>

                    {/* Single concise reason + match percentage */}
                    <p className="text-xs text-zinc-300 flex items-center gap-1 min-w-0 leading-snug">
                      <span className="truncate">{shortReason}</span>
                      <span className="text-rose-400 font-semibold tabular-nums shrink-0 whitespace-nowrap">
                        · {item.matchScore}% match
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/[0.06]">
                    {onToggleList && lists.length > 0 ? (
                      <ListPickerMenu
                        item={item}
                        lists={lists}
                        userItem={userItem}
                        onToggleList={onToggleList}
                        compact
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleWantToWatch(item)}
                        className="min-h-[36px] px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors bg-[#1A1D26] text-zinc-300 hover:bg-[#232734] hover:text-white"
                      >
                        <Bookmark className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Adicionar à lista</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleWatched(item)}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                        isWatched
                          ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                          : 'bg-[#1A1D26] text-zinc-300 hover:bg-[#232734] hover:text-white'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isWatched ? 'Visto' : 'Já vi'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
