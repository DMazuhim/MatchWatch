import React, { useEffect, useState } from 'react';
import { Film, Loader2, Star, X } from 'lucide-react';
import { fetchSharedList } from '../lib/sharedLists';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import type { MediaItem, SharedListSnapshot } from '../types';

interface SharedListModalProps {
  shareId: string;
  onClose: () => void;
  onOpenDetail?: (item: MediaItem) => void;
}

export const SharedListModal: React.FC<SharedListModalProps> = ({
  shareId,
  onClose,
  onOpenDetail,
}) => {
  const [data, setData] = useState<SharedListSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSharedList(shareId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] bg-[#13151C] sm:rounded-3xl rounded-t-3xl border border-white/[0.08] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">
              {data ? data.name : 'Lista compartilhada'}
            </h2>
            {data && (
              <p className="text-xs text-zinc-400">
                Por {data.ownerName} (@{data.ownerHandle}) · {data.items.length} títulos
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar lista compartilhada"
            className="min-h-[38px] min-w-[38px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 flex items-center justify-center text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : !data ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-zinc-300">Lista não encontrada</p>
              <p className="text-xs text-zinc-500">
                Este link pode ter sido removido pelo autor.
              </p>
            </div>
          ) : data.items.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">
              Esta lista ainda não tem títulos.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {data.items.map((item) => {
                const poster = getTmdbImageUrl(item.posterPath, 'w342');
                return (
                  <button
                    key={item.itemKey}
                    type="button"
                    onClick={() => {
                      if (!onOpenDetail) return;
                      onOpenDetail({
                        itemKey: item.itemKey,
                        tmdbId: item.tmdbId,
                        mediaType: item.mediaType,
                        title: item.title,
                        overview: '',
                        posterPath: item.posterPath,
                        backdropPath: '',
                        voteAverage: item.voteAverage,
                        releaseDate: item.releaseDate || '',
                        runtime: 0,
                        numberOfSeasons: 0,
                        genreIds: [],
                        genres: [],
                        providerIds: [],
                        providerNames: [],
                      });
                    }}
                    className="text-left group space-y-1.5"
                  >
                    <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#1A1D26]">
                      {poster ? (
                        <img
                          src={poster}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600">
                          <Film className="w-6 h-6" />
                        </div>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-zinc-100 line-clamp-1">
                      {item.title}
                    </div>
                    {item.voteAverage > 0 && (
                      <div className="text-[11px] text-zinc-400 inline-flex items-center gap-1 tabular-nums">
                        <Star className="w-3 h-3 fill-amber-400/90 text-amber-400/90" />
                        {item.voteAverage.toFixed(1)}
                      </div>
                    )}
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
