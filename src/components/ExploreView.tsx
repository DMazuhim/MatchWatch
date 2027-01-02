import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Film, Loader2, RotateCcw } from 'lucide-react';
import { discoverMedia } from '../lib/tmdbClient';
import { ContinueWatchingStrip } from './ContinueWatchingStrip';
import { DEFAULT_FILTERS, FilterBar } from './FilterBar';
import { MediaCard } from './MediaCard';
import type {
  GenreOption,
  MediaFilters,
  MediaItem,
  UserList,
  UserMediaItem,
  WatchProvider,
} from '../types';

const EXPLORE_FILTERS_STORAGE_KEY = 'cinematch_explore_filters_v1';

function loadSavedFilters(): MediaFilters {
  try {
    const raw = localStorage.getItem(EXPLORE_FILTERS_STORAGE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const parsed = JSON.parse(raw) as Partial<MediaFilters>;
    return {
      ...DEFAULT_FILTERS,
      ...parsed,
      query: '',
      genreIds: Array.isArray(parsed.genreIds) ? parsed.genreIds : [],
      providerIds: Array.isArray(parsed.providerIds) ? parsed.providerIds : [],
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

function hasCustomFilters(f: MediaFilters): boolean {
  return (
    f.mediaType !== DEFAULT_FILTERS.mediaType ||
    f.genreIds.length > 0 ||
    f.providerIds.length > 0 ||
    f.onlyMyStreamings !== DEFAULT_FILTERS.onlyMyStreamings ||
    f.minRating !== DEFAULT_FILTERS.minRating ||
    f.yearFrom !== DEFAULT_FILTERS.yearFrom ||
    f.yearTo !== DEFAULT_FILTERS.yearTo ||
    f.runtimeBucket !== DEFAULT_FILTERS.runtimeBucket ||
    f.sortBy !== DEFAULT_FILTERS.sortBy
  );
}

interface ExploreViewProps {
  embedded?: boolean;
  uid?: string;
  mediaItems?: UserMediaItem[];
  lists?: UserList[];
  genres: GenreOption[];
  providers: WatchProvider[];
  userStreamingIds: number[];
  mediaMap: Map<string, UserMediaItem>;
  tmdbConfigured: boolean;
  tmdbConfigError: string | null;
  onOpenDetail: (
    item: MediaItem,
    options?: { initialTab?: 'seasons'; initialSeasonNumber?: number }
  ) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onToggleList?: (item: MediaItem, listId: string) => Promise<void>;
  onToggleWatched: (item: MediaItem) => void;
  onOpenStreamingSettings: () => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  embedded = false,
  uid,
  mediaItems = [],
  lists = [],
  genres,
  providers,
  userStreamingIds,
  mediaMap,
  tmdbConfigured,
  tmdbConfigError,
  onOpenDetail,
  onToggleWantToWatch,
  onToggleList,
  onToggleWatched,
  onOpenStreamingSettings,
}) => {
  const [filters, setFilters] = useState<MediaFilters>(loadSavedFilters);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      const toPersist: Partial<MediaFilters> = { ...filters, query: '' };
      localStorage.setItem(EXPLORE_FILTERS_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // Ignore storage quota errors
    }
  }, [filters]);

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    try {
      localStorage.removeItem(EXPLORE_FILTERS_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!tmdbConfigured) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        let currentPage = 1;
        const collected: MediaItem[] = [];
        const seen = new Set<string>();
        let maxPages = 1;

        while (currentPage <= maxPages) {
          const res = await discoverMedia(filters, userStreamingIds, currentPage);
          maxPages = res.totalPages;
          for (const row of res.results) {
            if (seen.has(row.itemKey)) continue;
            seen.add(row.itemKey);
            collected.push(row);
          }
          const unwatchedCount = collected.filter(
            (row) => !mediaMap.get(row.itemKey)?.watched
          ).length;
          if (unwatchedCount >= 15 || currentPage >= maxPages) break;
          currentPage += 1;
        }

        if (!cancelled) {
          setItems(collected);
          setPage(currentPage);
          setTotalPages(maxPages);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar catálogo.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, filters.query ? 350 : 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters, userStreamingIds, tmdbConfigured]);

  const visibleItems = useMemo(
    () => items.filter((item) => !mediaMap.get(item.itemKey)?.watched),
    [items, mediaMap]
  );

  const handleLoadMore = async () => {
    if (loadingMore || page >= totalPages) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await discoverMedia(filters, userStreamingIds, nextPage);
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.itemKey));
        const fresh = res.results.filter((i) => !seen.has(i.itemKey));
        return [...prev, ...fresh];
      });
      setPage(nextPage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar mais títulos.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          {!embedded && (
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight text-balance">
              Explorar filmes e séries
            </h1>
          )}
          <p className="text-sm text-zinc-400">
            Filtre por nota, gênero, data, duração e pelos streamings que você assina.
          </p>
        </div>

        {hasCustomFilters(filters) && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 self-start md:self-auto whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros</span>
          </button>
        )}
      </div>

      {uid && !filters.query.trim() && (
        <ContinueWatchingStrip
          uid={uid}
          mediaItems={mediaItems}
          onOpenDetail={onOpenDetail}
        />
      )}

      <FilterBar
        filters={filters}
        onChange={setFilters}
        genres={genres}
        providers={providers}
        userStreamingIds={userStreamingIds}
        onOpenStreamingSettings={onOpenStreamingSettings}
      />

      {!tmdbConfigured ? (
        <div className="rounded-2xl bg-[#13151C] p-6 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-400/90 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white">
              Chave do TMDB pendente no servidor
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Adicione <code className="font-mono text-zinc-200">TMDB_READ_TOKEN</code> nas
              variáveis de ambiente do servidor para carregar filmes, séries e catálogos de
              streaming do Brasil.
            </p>
          </div>
        </div>
      ) : tmdbConfigError ? (
        <div className="rounded-2xl bg-[#13151C] p-6 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white">Erro ao carregar configuração do TMDB</h3>
            <p className="text-xs text-zinc-400">{tmdbConfigError}</p>
          </div>
        </div>
      ) : errorMsg ? (
        <div className="rounded-2xl bg-[#13151C] p-6 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white">Erro ao carregar títulos</h3>
            <p className="text-xs text-zinc-400">{errorMsg}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-7">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="animate-pulse space-y-2.5">
              <div className="aspect-[2/3] rounded-xl bg-[#151821]" />
              <div className="space-y-1.5">
                <div className="h-4 bg-[#151821] rounded w-3/4" />
                <div className="h-3 bg-[#151821] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-[#13151C] p-10 text-center space-y-3">
          <Film className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">
              {items.length > 0
                ? 'Você já assistiu todos os títulos desta página'
                : 'Nenhum título encontrado'}
            </h3>
            <p className="text-xs text-zinc-400">
              {items.length > 0
                ? 'Carregue mais resultados ou ajuste os filtros para descobrir novidades.'
                : 'Ajuste os filtros de nota, duração, gênero ou streaming para ver mais resultados.'}
            </p>
          </div>
          {items.length > 0 && page < totalPages && (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="min-h-[42px] px-5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-100 inline-flex items-center gap-2"
            >
              {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loadingMore ? 'Carregando...' : 'Carregar mais títulos'}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-7">
            {visibleItems.map((item) => (
              <MediaCard
                key={item.itemKey}
                item={item}
                userItem={mediaMap.get(item.itemKey)}
                userStreamingIds={userStreamingIds}
                allProviders={providers}
                lists={lists}
                onOpenDetail={(media) => onOpenDetail(media)}
                onToggleWantToWatch={onToggleWantToWatch}
                onToggleList={onToggleList}
                onToggleWatched={onToggleWatched}
              />
            ))}
          </div>

          {page < totalPages && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="min-h-[44px] px-6 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
              >
                {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loadingMore ? 'Carregando...' : 'Carregar mais títulos'}</span>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
