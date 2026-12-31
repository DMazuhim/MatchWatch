import React, { useEffect, useState } from 'react';
import { Film, Loader2, Search, Star, X } from 'lucide-react';
import { discoverMedia, getTmdbImageUrl } from '../lib/tmdbClient';
import { DEFAULT_FILTERS } from './FilterBar';
import type { FavoriteMediaRef, MediaItem, UserMediaItem } from '../types';

interface FavoritePickerModalProps {
  existingKeys: string[];
  localItems: UserMediaItem[];
  onSelect: (fav: FavoriteMediaRef) => Promise<void> | void;
  onClose: () => void;
}

export const FavoritePickerModal: React.FC<FavoritePickerModalProps> = ({
  existingKeys,
  localItems,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await discoverMedia(
          { ...DEFAULT_FILTERS, query: trimmed, mediaType: 'all' },
          [],
          1
        );
        if (!cancelled) {
          setResults(res.results.slice(0, 16));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Erro ao buscar no catálogo.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  // Prioritize watched items with highest user rating for quick picks
  const quickPicks = [...localItems]
    .sort((a, b) => {
      if (a.watched !== b.watched) return a.watched ? -1 : 1;
      return (b.userRating || 0) - (a.userRating || 0);
    })
    .slice(0, 12);

  const displayList: MediaItem[] = query.trim() ? results : quickPicks;

  const handlePick = async (item: MediaItem) => {
    if (existingKeys.includes(item.itemKey)) return;
    await onSelect({
      itemKey: item.itemKey,
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
      title: item.title,
      posterPath: item.posterPath || '',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-xl h-[82dvh] md:h-auto md:max-h-[80vh] rounded-t-3xl md:rounded-3xl bg-[#13151C] border-t md:border border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Mobile drag handle */}
        <div className="md:hidden pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <h3 className="text-base font-bold text-white">Escolher obra favorita</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-zinc-800/80 text-zinc-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-4 py-3 border-b border-zinc-800/70 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
              placeholder="Buscar filme ou série no catálogo..."
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-[#1B1E28] border border-zinc-700 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <div className="text-[11px] font-medium text-zinc-400">
            {query.trim()
              ? 'Resultados do catálogo'
              : quickPicks.length > 0
                ? 'Suas obras assistidas e salvas'
                : 'Digite acima para buscar um filme ou série'}
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
              <span>Buscando...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 p-3 text-xs text-rose-200">
              {error}
            </div>
          ) : displayList.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-zinc-500">
              <Film className="w-8 h-8 mx-auto opacity-60" />
              <p className="text-xs">
                {query.trim()
                  ? 'Nenhum título encontrado.'
                  : 'Use a busca acima para adicionar suas 3 obras favoritas.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {displayList.map((item) => {
                const alreadyAdded = existingKeys.includes(item.itemKey);
                const posterUrl = getTmdbImageUrl(item.posterPath, 'w185');
                return (
                  <button
                    key={item.itemKey}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => handlePick(item)}
                    className={`p-2 rounded-xl border flex items-center gap-3 text-left transition-colors ${
                      alreadyAdded
                        ? 'bg-[#1B1E28]/50 border-zinc-800 opacity-50 cursor-not-allowed'
                        : 'bg-[#1B1E28] border-zinc-800 hover:border-rose-500/60 hover:bg-zinc-800/80'
                    }`}
                  >
                    {posterUrl ? (
                      <img
                        src={posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-14 rounded-lg object-cover shrink-0 bg-zinc-900"
                      />
                    ) : (
                      <div className="w-10 h-14 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4 text-zinc-500" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-semibold text-white line-clamp-2 leading-tight">
                        {item.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <span>{item.mediaType === 'tv' ? 'Série' : 'Filme'}</span>
                        {item.releaseDate && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{item.releaseDate.slice(0, 4)}</span>
                          </>
                        )}
                        {item.voteAverage > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 text-amber-400 font-mono">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {item.voteAverage.toFixed(1)}
                            </span>
                          </>
                        )}
                      </div>
                      {alreadyAdded && (
                        <div className="text-[10px] text-emerald-400 font-medium">
                          Já está nos favoritos
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
