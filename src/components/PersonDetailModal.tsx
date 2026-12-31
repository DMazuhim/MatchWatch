import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Film, Loader2, MapPin, Star, Tv, User, X } from 'lucide-react';
import { fetchPersonDetail, formatDateBR, getTmdbImageUrl } from '../lib/tmdbClient';
import type { MediaItem, PersonDetail } from '../types';

interface PersonDetailModalProps {
  personId: number;
  initialName?: string;
  initialProfilePath?: string;
  onClose: () => void;
  onOpenMedia: (item: MediaItem) => void;
}

function calcAge(birthday: string, deathday?: string): number | null {
  if (!birthday) return null;
  const b = new Date(birthday);
  if (Number.isNaN(b.getTime())) return null;
  const end = deathday ? new Date(deathday) : new Date();
  let age = end.getFullYear() - b.getFullYear();
  const m = end.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && end.getDate() < b.getDate())) age--;
  return age >= 0 ? age : null;
}

export const PersonDetailModal: React.FC<PersonDetailModalProps> = ({
  personId,
  initialName,
  initialProfilePath,
  onClose,
  onOpenMedia,
}) => {
  const [person, setPerson] = useState<PersonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [sortBy, setSortBy] = useState<'popularity' | 'newest' | 'rating'>('popularity');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBioExpanded(false);
    setPerson(null);

    fetchPersonDetail(personId)
      .then((data) => {
        if (!cancelled) setPerson(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Não foi possível carregar este perfil.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [personId]);

  const filteredCredits = useMemo(() => {
    const list = (person?.credits || []).filter((c) =>
      typeFilter === 'all' ? true : c.mediaType === typeFilter
    );
    if (sortBy === 'newest') {
      return [...list].sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
    }
    if (sortBy === 'rating') {
      return [...list].sort((a, b) => b.voteAverage - a.voteAverage);
    }
    return [...list].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  }, [person, typeFilter, sortBy]);

  const displayName = person?.name || initialName || 'Artista';
  const photoUrl = getTmdbImageUrl(person?.profilePath || initialProfilePath, 'w342');
  const age = person ? calcAge(person.birthday, person.deathday) : null;
  const movieCount = (person?.credits || []).filter((c) => c.mediaType === 'movie').length;
  const tvCount = (person?.credits || []).filter((c) => c.mediaType === 'tv').length;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-3xl h-[92dvh] md:h-auto md:max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl bg-[#13151C] border-t md:border border-zinc-800 shadow-2xl"
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-2.5 pb-1 bg-[#13151C] sticky top-0 z-20">
          <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto" />
        </div>

        {/* Header */}
        <div className="relative p-4 sm:p-6 pb-4 border-b border-zinc-800/80 flex gap-4 items-start">
          <div className="w-24 sm:w-28 aspect-[2/3] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-700 shrink-0">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-zinc-600">
                <User className="w-8 h-8" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 pr-10 space-y-1.5">
            {person?.knownForDepartment && (
              <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                {person.knownForDepartment}
              </div>
            )}
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-tight">
              {displayName}
            </h2>

            {person?.birthday && (
              <div className="text-xs text-zinc-400 flex items-center gap-1.5 flex-wrap">
                <Calendar className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>
                  {formatDateBR(person.birthday)}
                  {age !== null ? ` (${age} anos)` : ''}
                </span>
              </div>
            )}

            {person?.placeOfBirth && (
              <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span className="line-clamp-1">{person.placeOfBirth}</span>
              </div>
            )}

            {person && (
              <div className="flex items-center gap-4 pt-1 text-xs font-mono tabular-nums text-zinc-300">
                <span className="inline-flex items-center gap-1">
                  <Film className="w-3.5 h-3.5 text-rose-400" />
                  {movieCount} {movieCount === 1 ? 'filme' : 'filmes'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Tv className="w-3.5 h-3.5 text-rose-400" />
                  {tvCount} {tvCount === 1 ? 'série' : 'séries'}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil do artista"
            className="absolute top-3 right-3 min-h-[40px] min-w-[40px] rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-12 flex items-center justify-center text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : error ? (
            <p className="text-xs text-rose-400 py-6 text-center">{error}</p>
          ) : (
            <>
              {/* Biography */}
              {person?.biography && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    Biografia
                  </h3>
                  <p
                    className={`text-xs sm:text-sm text-zinc-300 leading-relaxed whitespace-pre-line ${
                      bioExpanded ? '' : 'line-clamp-4'
                    }`}
                  >
                    {person.biography}
                  </p>
                  {person.biography.length > 260 && (
                    <button
                      type="button"
                      onClick={() => setBioExpanded((v) => !v)}
                      className="text-xs font-medium text-rose-400 hover:text-rose-300"
                    >
                      {bioExpanded ? 'Ver menos' : 'Ler biografia completa'}
                    </button>
                  )}
                </div>
              )}

              {/* Filmography Controls */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'all', label: `Todos (${person?.credits.length || 0})` },
                        { id: 'movie', label: `Filmes (${movieCount})` },
                        { id: 'tv', label: `Séries (${tvCount})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTypeFilter(opt.id)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                          typeFilter === opt.id
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-[#1B1E28] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'popularity' | 'newest' | 'rating')
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-800 text-xs text-zinc-200"
                  >
                    <option value="popularity">Mais populares</option>
                    <option value="newest">Mais recentes</option>
                    <option value="rating">Melhor nota</option>
                  </select>
                </div>

                {filteredCredits.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-6 text-center">
                    Nenhuma obra encontrada neste filtro.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {filteredCredits.map((credit) => {
                      const posterUrl = getTmdbImageUrl(credit.posterPath, 'w342');
                      const year = credit.releaseDate ? credit.releaseDate.slice(0, 4) : '';
                      return (
                        <button
                          key={credit.itemKey}
                          type="button"
                          onClick={() => onOpenMedia(credit)}
                          className="text-left rounded-xl bg-[#1B1E28] border border-zinc-800/80 hover:border-rose-500/60 overflow-hidden flex flex-col transition-colors group"
                        >
                          <div className="aspect-[2/3] w-full bg-zinc-900 overflow-hidden relative">
                            {posterUrl ? (
                              <img
                                src={posterUrl}
                                alt={credit.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-zinc-600">
                                <Film className="w-7 h-7" />
                              </div>
                            )}
                            {credit.voteAverage > 0 && (
                              <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[11px] font-mono tabular-nums text-amber-400 inline-flex items-center gap-0.5">
                                <Star className="w-3 h-3 fill-amber-400" />
                                {credit.voteAverage.toFixed(1)}
                              </div>
                            )}
                          </div>
                          <div className="p-2.5 space-y-0.5">
                            <div className="text-xs font-semibold text-white line-clamp-1">
                              {credit.title}
                            </div>
                            <div className="text-[11px] text-zinc-400 line-clamp-1">
                              {credit.role}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500">
                              {credit.mediaType === 'tv' ? 'Série' : 'Filme'}
                              {year ? ` · ${year}` : ''}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
