import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Circle,
  Clapperboard,
  Eye,
  Loader2,
  MessageSquare,
  PenTool,
  Play,
  Plus,
  Send,
  Star,
  User,
  Users,
  X,
} from 'lucide-react';
import { buildCharacterVoteScopeKey } from '../lib/characterVotes';
import {
  fetchEpisodeCredits,
  fetchMediaDetails,
  fetchSeasonDetails,
  formatDateBR,
  formatRuntime,
  getTmdbImageUrl,
} from '../lib/tmdbClient';
import {
  syncNextEpisodeInfo,
  toggleEpisodeWatched,
  toggleSeasonWatched,
  toggleStreamingAlert,
} from '../lib/userActions';
import { CharacterCastVoting } from './CharacterCastVoting';
import { ForumSection } from './ForumSection';
import { RecommendModal } from './RecommendModal';
import { formatStarScore, StarRatingPicker } from './StarRatingPicker';
import { WatchAndRaveSection } from './WatchAndRaveSection';
import type {
  EpisodeCredits,
  ForumScopeType,
  MediaFullDetails,
  MediaItem,
  PersonCredit,
  PublicProfile,
  SeasonDetail,
  UserList,
  UserMediaItem,
  UserProfile,
  WatchProvider,
} from '../types';

type DetailTab = 'overview' | 'credits' | 'seasons' | 'forum';

interface MediaDetailModalProps {
  profile: UserProfile;
  item: MediaItem;
  userItem?: UserMediaItem;
  lists: UserList[];
  userStreamingIds: number[];
  allProviders: WatchProvider[];
  onClose: () => void;
  onToggleList: (item: MediaItem, listId: string) => Promise<void>;
  onToggleWatched: (item: MediaItem, watched: boolean, rating?: number) => Promise<void>;
  onCreateListAndAdd: (item: MediaItem, name: string) => Promise<void>;
  acceptedFriendProfiles?: PublicProfile[];
  acceptedFriendUids?: string[];
  onOpenPerson?: (personId: number, name: string, profilePath?: string) => void;
  onOpenUser?: (uid: string) => void;
  initialTab?: DetailTab;
  initialSeasonNumber?: number;
}

const PersonAvatarCard: React.FC<{
  person: PersonCredit;
  compact?: boolean;
  onClick?: () => void;
}> = ({ person, compact = false, onClick }) => {
  const imgUrl = getTmdbImageUrl(person.profilePath, 'w185');
  const initials = person.name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  if (compact) {
    const inner = (
      <>
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={person.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-full object-cover shrink-0 bg-[#1A1D26]"
          />
        ) : (
          <div className="w-11 h-11 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-semibold text-zinc-400 shrink-0">
            {initials || <User className="w-4 h-4" />}
          </div>
        )}
        <div className="min-w-0 text-left">
          <div className="text-xs font-semibold text-zinc-100 truncate">
            {person.name}
          </div>
          <div className="text-[11px] text-zinc-400 truncate">{person.role}</div>
        </div>
      </>
    );

    if (onClick) {
      return (
        <button
          type="button"
          onClick={onClick}
          className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-[#1A1D26] hover:bg-[#232734] transition-colors min-w-0 cursor-pointer"
        >
          {inner}
        </button>
      );
    }

    return (
      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#1A1D26] min-w-0">
        {inner}
      </div>
    );
  }

  const cardInner = (
    <>
      <div className="aspect-[2/3] w-full bg-zinc-900 overflow-hidden">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={person.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 gap-1">
            <User className="w-7 h-7" />
            <span className="text-xs font-medium">{initials}</span>
          </div>
        )}
      </div>
      <div className="p-2.5 space-y-0.5 text-left">
        <div className="text-xs font-semibold text-white line-clamp-1">{person.name}</div>
        <div className="text-[11px] text-zinc-400 line-clamp-1">{person.role}</div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group w-full rounded-xl bg-[#1A1D26] hover:bg-[#232734] transition-colors overflow-hidden flex flex-col cursor-pointer"
      >
        {cardInner}
      </button>
    );
  }

  return (
    <div className="rounded-xl bg-[#1A1D26] overflow-hidden flex flex-col">
      {cardInner}
    </div>
  );
};

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  profile,
  item,
  userItem,
  lists,
  userStreamingIds,
  allProviders,
  onClose,
  onToggleList,
  onToggleWatched,
  onCreateListAndAdd,
  acceptedFriendProfiles = [],
  acceptedFriendUids = [],
  onOpenPerson,
  onOpenUser,
  initialTab,
  initialSeasonNumber,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab || 'overview');
  const [newListName, setNewListName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRecommendModal, setShowRecommendModal] = useState(false);
  const [showTrailer, setShowTrailer] = useState(false);
  const [epBusy, setEpBusy] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);

  const [details, setDetails] = useState<MediaFullDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Seasons / Episodes state (TV)
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(initialSeasonNumber || 1);
  const [seasonCache, setSeasonCache] = useState<Record<number, SeasonDetail>>({});
  const [loadingSeason, setLoadingSeason] = useState(false);

  // Forum scope state
  const [forumScopeType, setForumScopeType] = useState<ForumScopeType>('work');
  const [forumSeasonNum, setForumSeasonNum] = useState<number>(initialSeasonNumber || 1);
  const [forumEpisodeNum, setForumEpisodeNum] = useState<number>(1);

  // Episode-specific cast state (TV)
  const [castMode, setCastMode] = useState<'series' | 'episode'>('series');
  const [castSeasonNum, setCastSeasonNum] = useState<number>(initialSeasonNumber || 1);
  const [castEpisodeNum, setCastEpisodeNum] = useState<number>(1);
  const [episodeCreditsCache, setEpisodeCreditsCache] = useState<Record<string, EpisodeCredits>>({});
  const [loadingEpisodeCredits, setLoadingEpisodeCredits] = useState(false);

  const isTV = item.mediaType === 'tv';

  // Fetch full TMDB details (credits with photos, directors, writers, seasons)
  useEffect(() => {
    let cancelled = false;
    setLoadingDetails(true);
    setDetails(null);
    setSeasonCache({});
    setEpisodeCreditsCache({});
    setCastMode('series');
    setActiveTab(initialTab || 'overview');
    setForumScopeType('work');
    setShowTrailer(false);

    fetchMediaDetails(item.mediaType, item.tmdbId)
      .then((full) => {
        if (cancelled) return;
        setDetails(full);
        if (full.seasons && full.seasons.length > 0) {
          const hasInitial =
            initialSeasonNumber &&
            full.seasons.some((s) => s.seasonNumber === initialSeasonNumber);
          const targetSeason = hasInitial
            ? initialSeasonNumber
            : full.seasons[0].seasonNumber;
          setSelectedSeasonNum(targetSeason);
          setForumSeasonNum(targetSeason);
          setCastSeasonNum(targetSeason);
          setCastEpisodeNum(1);
        }
        if (
          full.mediaType === 'tv' &&
          full.nextEpisodeToAir &&
          userItem &&
          userItem.nextEpisodeToAirLabel !== '__COMPLETED__'
        ) {
          const ep = full.nextEpisodeToAir;
          const label = `T${ep.seasonNumber}E${ep.episodeNumber}${ep.name ? ` · ${ep.name}` : ''}`;
          if (
            userItem.nextEpisodeToAirDate !== ep.airDate ||
            userItem.nextEpisodeToAirLabel !== label
          ) {
            syncNextEpisodeInfo(profile.uid, item.itemKey, ep.airDate, label);
          }
        }
      })
      .catch(() => {
        // Keep base item info visible if extra details fail
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item.mediaType, item.tmdbId]);

  const loadSeason = async (seasonNumber: number) => {
    if (!isTV || seasonCache[seasonNumber]) return;
    setLoadingSeason(true);
    try {
      const data = await fetchSeasonDetails(item.tmdbId, seasonNumber);
      setSeasonCache((prev) => ({ ...prev, [seasonNumber]: data }));
      if (data.episodes.length > 0 && forumEpisodeNum > data.episodes.length) {
        setForumEpisodeNum(data.episodes[0].episodeNumber);
      }
    } catch {
      // ignore season load failure
    } finally {
      setLoadingSeason(false);
    }
  };

  useEffect(() => {
    if (
      isTV &&
      (activeTab === 'seasons' ||
        (activeTab === 'forum' && forumScopeType === 'episode') ||
        (activeTab === 'credits' && castMode === 'episode'))
    ) {
      const targetSeason =
        activeTab === 'forum'
          ? forumSeasonNum
          : activeTab === 'credits'
          ? castSeasonNum
          : selectedSeasonNum;
      loadSeason(targetSeason);
    }
  }, [isTV, activeTab, selectedSeasonNum, forumScopeType, forumSeasonNum, castMode, castSeasonNum]);

  useEffect(() => {
    if (!isTV || activeTab !== 'credits' || castMode !== 'episode') return;
    const epKey = `${castSeasonNum}:${castEpisodeNum}`;
    if (episodeCreditsCache[epKey]) return;

    let cancelled = false;
    setLoadingEpisodeCredits(true);
    fetchEpisodeCredits(item.tmdbId, castSeasonNum, castEpisodeNum)
      .then((credits) => {
        if (cancelled) return;
        setEpisodeCreditsCache((prev) => ({ ...prev, [epKey]: credits }));
      })
      .catch(() => {
        // Keep UI graceful if episode credits fail
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodeCredits(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isTV, activeTab, castMode, castSeasonNum, castEpisodeNum, item.tmdbId, episodeCreditsCache]);

  const effectiveItem = details || item;
  const backdropUrl = getTmdbImageUrl(
    effectiveItem.backdropPath || effectiveItem.posterPath,
    'w780'
  );
  const posterUrl = getTmdbImageUrl(effectiveItem.posterPath, 'w342');
  const isWatched = Boolean(userItem?.watched);
  const userRating = userItem?.userRating || 0;

  const resolvedProviders: WatchProvider[] =
    effectiveItem.providers && effectiveItem.providers.length > 0
      ? effectiveItem.providers
      : (effectiveItem.providerIds || [])
          .map((pid) => allProviders.find((p) => p.id === pid))
          .filter((p): p is WatchProvider => Boolean(p));

  const seasons = details?.seasons || [];
  const activeSeasonDetail = seasonCache[selectedSeasonNum];
  const forumSeasonDetail = seasonCache[forumSeasonNum];

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim() || busy) return;
    setBusy(true);
    try {
      await onCreateListAndAdd(effectiveItem, newListName.trim());
      setNewListName('');
    } finally {
      setBusy(false);
    }
  };

  const openSeasonForum = (seasonNumber: number) => {
    setForumScopeType('season');
    setForumSeasonNum(seasonNumber);
    setActiveTab('forum');
  };

  const openEpisodeForum = (seasonNumber: number, episodeNumber: number) => {
    setForumScopeType('episode');
    setForumSeasonNum(seasonNumber);
    setForumEpisodeNum(episodeNumber);
    setActiveTab('forum');
  };

  const openEpisodeCast = (seasonNumber: number, episodeNumber: number) => {
    setCastMode('episode');
    setCastSeasonNum(seasonNumber);
    setCastEpisodeNum(episodeNumber);
    setActiveTab('credits');
  };

  const currentForumLabel = (() => {
    if (forumScopeType === 'season') {
      return `Fórum · Temporada ${forumSeasonNum}`;
    }
    if (forumScopeType === 'episode') {
      const ep = forumSeasonDetail?.episodes.find(
        (e) => e.episodeNumber === forumEpisodeNum
      );
      return ep
        ? `Fórum · T${forumSeasonNum}E${forumEpisodeNum}: ${ep.name}`
        : `Fórum · T${forumSeasonNum}E${forumEpisodeNum}`;
    }
    return isTV ? 'Fórum da Série' : 'Fórum do Filme';
  })();

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'overview', label: 'Visão Geral' },
    { id: 'credits', label: 'Elenco & Equipe' },
    ...(isTV ? [{ id: 'seasons' as const, label: `Temporadas${seasons.length > 0 ? ` (${seasons.length})` : ''}` }] : []),
    { id: 'forum', label: 'Fórum' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-3xl h-[94dvh] md:h-auto md:max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl bg-[#13151C] border-t md:border border-zinc-800 shadow-2xl"
      >
        {/* Drag handle on mobile */}
        <div className="md:hidden pt-2.5 pb-1 bg-[#13151C]">
          <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto" />
        </div>

        {/* Hero Backdrop */}
        <div className="relative h-36 sm:h-48 md:h-56 w-full bg-[#1B1E28] overflow-hidden">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt={effectiveItem.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-75"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#13151C] via-[#13151C]/50 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="absolute top-3 right-3 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/65 hover:bg-black/85 text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pb-10 -mt-12 sm:-mt-14 relative space-y-5">
          {/* Header Row */}
          <div className="flex gap-3 sm:gap-4 items-end">
            {posterUrl && (
              <img
                src={posterUrl}
                alt={effectiveItem.title}
                referrerPolicy="no-referrer"
                className="w-20 sm:w-24 md:w-28 aspect-[2/3] rounded-xl object-cover border border-zinc-700 shadow-lg shrink-0"
              />
            )}
            <div className="space-y-1 pb-1 min-w-0">
              <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 text-xs text-zinc-400">
                <span>{isTV ? 'Série' : 'Filme'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-400 font-semibold inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                  {effectiveItem.voteAverage > 0 ? effectiveItem.voteAverage.toFixed(1) : 'S/N'}
                </span>
                {isWatched && userRating > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-emerald-400">
                      Sua nota: {formatStarScore(userRating)}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-lg sm:text-xl md:text-2xl font-bold text-white leading-tight line-clamp-2">
                {effectiveItem.title}
              </h2>
              {details?.tagline && (
                <p className="text-xs italic text-zinc-400 line-clamp-1">
                  &ldquo;{details.tagline}&rdquo;
                </p>
              )}
              <p className="text-[11px] sm:text-xs text-zinc-400 font-mono tabular-nums">
                {formatDateBR(effectiveItem.releaseDate)} ·{' '}
                {formatRuntime(
                  effectiveItem.runtime,
                  effectiveItem.mediaType,
                  effectiveItem.numberOfSeasons
                )}
              </p>
              {effectiveItem.genres.length > 0 && (
                <p className="text-[11px] sm:text-xs text-zinc-300 line-clamp-1">
                  {effectiveItem.genres.join(' · ')}
                </p>
              )}
            </div>
          </div>

          {/* Sticky Mobile-First Section Tabs */}
          <div className="sticky top-0 md:top-0 z-20 -mx-4 sm:-mx-5 px-4 sm:px-5 bg-[#13151C]/95 backdrop-blur-md flex items-center gap-1 border-b border-zinc-800 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 sm:px-4 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-rose-500/40 rounded-t-lg ${
                  activeTab === tab.id
                    ? 'border-rose-500 text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <p className="text-sm text-zinc-300 leading-relaxed">
                {effectiveItem.overview || 'Sinopse indisponível em português para este título.'}
              </p>

              {/* Quick Crew Summary */}
              {details && (details.directors.length > 0 || details.writers.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1 border-t border-white/[0.06]">
                  {details.directors.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <div className="text-zinc-400 font-medium inline-flex items-center gap-1.5">
                        <Clapperboard className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{isTV ? 'Criação / Direção' : 'Direção'}</span>
                      </div>
                      <p className="text-zinc-100 leading-relaxed flex flex-wrap gap-x-1">
                        {details.directors.slice(0, 4).map((d, idx) => (
                          <span key={`ov-dir-${d.id}`}>
                            {onOpenPerson ? (
                              <button
                                type="button"
                                onClick={() => onOpenPerson(d.id, d.name, d.profilePath)}
                                className="hover:text-rose-400 underline decoration-zinc-700 underline-offset-2 transition-colors"
                              >
                                {d.name}
                              </button>
                            ) : (
                              d.name
                            )}
                            {idx < Math.min(details.directors.length, 4) - 1 ? ',' : ''}
                          </span>
                        ))}
                      </p>
                    </div>
                  )}
                  {details.writers.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <div className="text-zinc-400 font-medium inline-flex items-center gap-1.5">
                        <PenTool className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Roteiro / Escrita</span>
                      </div>
                      <p className="text-zinc-100 leading-relaxed flex flex-wrap gap-x-1">
                        {details.writers.slice(0, 4).map((w, idx) => (
                          <span key={`ov-wri-${w.id}`}>
                            {onOpenPerson ? (
                              <button
                                type="button"
                                onClick={() => onOpenPerson(w.id, w.name, w.profilePath)}
                                className="hover:text-rose-400 underline decoration-zinc-700 underline-offset-2 transition-colors"
                              >
                                {w.name}
                              </button>
                            ) : (
                              w.name
                            )}
                            {idx < Math.min(details.writers.length, 4) - 1 ? ',' : ''}
                          </span>
                        ))}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Official Trailer + Next Episode Banner */}
              {(details?.trailerKey || details?.nextEpisodeToAir) && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {details?.trailerKey && (
                      <button
                        type="button"
                        onClick={() => setShowTrailer((v) => !v)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#1F2330] hover:bg-[#272C3A] border border-white/[0.08] text-xs font-semibold text-white inline-flex items-center gap-2 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-rose-400 text-rose-400" />
                        <span>{showTrailer ? 'Ocultar trailer' : 'Ver trailer'}</span>
                      </button>
                    )}
                    {details?.nextEpisodeToAir?.airDate && (
                      <span className="text-xs text-zinc-300 bg-[#1A1D26] px-3 py-2 rounded-xl">
                        Próxima estreia:{' '}
                        <strong className="text-white">
                          T{details.nextEpisodeToAir.seasonNumber}E{details.nextEpisodeToAir.episodeNumber}
                        </strong>{' '}
                        em {formatDateBR(details.nextEpisodeToAir.airDate)}
                      </span>
                    )}
                  </div>

                  {showTrailer && details?.trailerKey && (
                    <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/[0.08]">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${details.trailerKey}?rel=0`}
                        title={details.trailerName || `Trailer de ${effectiveItem.title}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Streaming Providers & Rave */}
              <WatchAndRaveSection
                title={effectiveItem.title}
                originalTitle={details?.originalTitle}
                mediaType={effectiveItem.mediaType}
                tmdbId={effectiveItem.tmdbId}
                providers={resolvedProviders}
                providerLinks={details?.providerLinks}
                userStreamingIds={userStreamingIds}
              />

              {/* "Avise-me" when unavailable on BR subscription streamings */}
              {!loadingDetails && resolvedProviders.length === 0 && (() => {
                const hasAlert = (profile.streamingAlertKeys || []).includes(effectiveItem.itemKey);
                return (
                  <button
                    type="button"
                    disabled={alertBusy}
                    onClick={async () => {
                      setAlertBusy(true);
                      try {
                        await toggleStreamingAlert(
                          profile.uid,
                          profile.streamingAlertKeys || [],
                          effectiveItem.itemKey
                        );
                      } finally {
                        setAlertBusy(false);
                      }
                    }}
                    className={`w-full min-h-[42px] px-4 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                      hasAlert
                        ? 'bg-rose-600/15 border-rose-500/40 text-rose-200'
                        : 'bg-[#1A1D26] border-white/[0.08] text-zinc-200 hover:bg-[#232734]'
                    }`}
                  >
                    <Bell className={`w-3.5 h-3.5 ${hasAlert ? 'fill-rose-400 text-rose-400' : ''}`} />
                    <span>
                      {hasAlert
                        ? 'Alerta ativado para quando chegar nos streamings'
                        : 'Avise-me quando chegar nos meus streamings'}
                    </span>
                  </button>
                );
              })()}

              {/* Watched + Star Rating + Recommend */}
              <div className="rounded-2xl bg-[#1A1D26] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Status de visualização</h4>
                    <p className="text-xs text-zinc-400">
                      {isWatched
                        ? 'Toque no botão para desmarcar como visto quando quiser.'
                        : 'Marque se você já assistiu, avalie ou indique para amigos.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowRecommendModal(true)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#252936] hover:bg-[#2F3444] text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Indicar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onToggleWatched(effectiveItem, !isWatched, userRating || undefined)
                      }
                      title={isWatched ? 'Clique para desmarcar como assistido' : 'Marcar como assistido'}
                      className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                        isWatched
                          ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                          : 'bg-rose-600 hover:bg-rose-500 text-white'
                      }`}
                    >
                      {isWatched ? <Check className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      <span>{isWatched ? 'Desmarcar visto' : 'Marcar assistido'}</span>
                    </button>
                  </div>
                </div>

                {isWatched && (
                  <div className="pt-3 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs text-zinc-300 font-medium">
                      Sua avaliação:
                    </span>
                    <StarRatingPicker
                      value={userRating}
                      onChange={(score) => onToggleWatched(effectiveItem, true, score)}
                    />
                  </div>
                )}
              </div>

              {/* Lists Selection */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-zinc-400">
                  Minhas listas para assistir
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lists.map((list) => {
                    const inList = Boolean(userItem?.listIds.includes(list.id));
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => onToggleList(effectiveItem, list.id)}
                        className={`min-h-[44px] px-3.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium transition-colors ${
                          inList
                            ? 'bg-rose-600/15 border-rose-500/50 text-white'
                            : 'bg-[#1B1E28] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span className="truncate">{list.name}</span>
                        {inList && <BookmarkCheck className="w-4 h-4 text-rose-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleCreateList} className="flex gap-2">
                  <input
                    type="text"
                    value={newListName}
                    onChange={(e) => setNewListName(e.target.value)}
                    maxLength={60}
                    placeholder="Criar nova lista (ex: Sexta de Terror)..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#1B1E28] border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={!newListName.trim() || busy}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-medium text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Criar e salvar</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: CAST & CREW */}
          {activeTab === 'credits' && (
            <div className="space-y-6">
              {loadingDetails ? (
                <div className="py-10 flex items-center justify-center text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : (
                <>
                  {/* TV Toggle: Series Cast vs Episode-specific Cast */}
                  {isTV && seasons.length > 0 && (
                    <div className="rounded-2xl bg-[#1B1E28]/70 border border-zinc-800 p-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCastMode('series')}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                            castMode === 'series'
                              ? 'bg-rose-600 border-rose-500 text-white'
                              : 'bg-[#13151C] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          Elenco da série
                        </button>
                        <button
                          type="button"
                          onClick={() => setCastMode('episode')}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                            castMode === 'episode'
                              ? 'bg-rose-600 border-rose-500 text-white'
                              : 'bg-[#13151C] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          Elenco por episódio (votar)
                        </button>
                      </div>

                      {castMode === 'episode' && (
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={castSeasonNum}
                            onChange={(e) => {
                              setCastSeasonNum(Number(e.target.value));
                              setCastEpisodeNum(1);
                            }}
                            className="min-h-[40px] px-3 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-white"
                          >
                            {seasons.map((s) => (
                              <option key={s.seasonNumber} value={s.seasonNumber}>
                                {s.seasonNumber === 0
                                  ? 'Especiais'
                                  : `Temporada ${s.seasonNumber}`}
                              </option>
                            ))}
                          </select>

                          <select
                            value={castEpisodeNum}
                            onChange={(e) => setCastEpisodeNum(Number(e.target.value))}
                            className="flex-1 min-w-[180px] min-h-[40px] px-3 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-white"
                          >
                            {seasonCache[castSeasonNum]?.episodes?.length ? (
                              seasonCache[castSeasonNum].episodes.map((ep) => (
                                <option key={ep.id} value={ep.episodeNumber}>
                                  E{String(ep.episodeNumber).padStart(2, '0')} · {ep.name}
                                </option>
                              ))
                            ) : (
                              <option value={castEpisodeNum}>Carregando episódios...</option>
                            )}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {/* EPISODE-SPECIFIC CAST & VOTING (TV) */}
                  {isTV && castMode === 'episode' ? (
                    (() => {
                      const epCredits = episodeCreditsCache[`${castSeasonNum}:${castEpisodeNum}`];
                      const epInfo = seasonCache[castSeasonNum]?.episodes?.find(
                        (e) => e.episodeNumber === castEpisodeNum
                      );
                      if (loadingEpisodeCredits && !epCredits) {
                        return (
                          <div className="py-10 flex items-center justify-center text-zinc-500">
                            <Loader2 className="w-6 h-6 animate-spin" />
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-5">
                          <div className="space-y-0.5">
                            <h3 className="text-sm font-semibold text-white">
                              Elenco de T{castSeasonNum}E{String(castEpisodeNum).padStart(2, '0')}
                              {epInfo ? ` · ${epInfo.name}` : ''}
                            </h3>
                            <p className="text-xs text-zinc-400">
                              Inclui elenco fixo e participações especiais deste episódio.
                            </p>
                          </div>

                          {epCredits && epCredits.directors.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Clapperboard className="w-3.5 h-3.5 text-rose-400" />
                                <span>Direção do episódio</span>
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                {epCredits.directors.map((p) => (
                                  <PersonAvatarCard
                                    key={`ep-dir-${p.id}`}
                                    person={p}
                                    compact
                                    onClick={
                                      onOpenPerson
                                        ? () => onOpenPerson(p.id, p.name, p.profilePath)
                                        : undefined
                                    }
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          {epCredits && epCredits.writers.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                                <PenTool className="w-3.5 h-3.5 text-rose-400" />
                                <span>Roteiro do episódio</span>
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                {epCredits.writers.map((p) => (
                                  <PersonAvatarCard
                                    key={`ep-wri-${p.id}`}
                                    person={p}
                                    compact
                                    onClick={
                                      onOpenPerson
                                        ? () => onOpenPerson(p.id, p.name, p.profilePath)
                                        : undefined
                                    }
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="space-y-2.5">
                            <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-rose-400" />
                              <span>Personagens do episódio</span>
                            </h4>
                            <CharacterCastVoting
                              uid={profile.uid}
                              itemKey={effectiveItem.itemKey}
                              scopeKey={buildCharacterVoteScopeKey(
                                effectiveItem.itemKey,
                                castSeasonNum,
                                castEpisodeNum
                              )}
                              cast={epCredits?.cast || []}
                              emptyMessage="Elenco específico indisponível para este episódio."
                              onOpenPerson={onOpenPerson}
                            />
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      {/* Directors / Creators */}
                      {details && details.directors.length > 0 && (
                        <div className="space-y-2.5">
                          <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                            <Clapperboard className="w-3.5 h-3.5 text-rose-400" />
                            <span>{isTV ? 'Criadores e Direção' : 'Direção'}</span>
                          </h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                            {details.directors.map((person) => (
                              <PersonAvatarCard
                                key={`dir-${person.id}`}
                                person={person}
                                compact
                                onClick={
                                  onOpenPerson
                                    ? () => onOpenPerson(person.id, person.name, person.profilePath)
                                    : undefined
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Writers */}
                      {details && details.writers.length > 0 && (
                        <div className="space-y-2.5">
                          <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                            <PenTool className="w-3.5 h-3.5 text-rose-400" />
                            <span>Escritores e Roteiro</span>
                          </h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                            {details.writers.map((person) => (
                              <PersonAvatarCard
                                key={`wri-${person.id}`}
                                person={person}
                                compact
                                onClick={
                                  onOpenPerson
                                    ? () => onOpenPerson(person.id, person.name, person.profilePath)
                                    : undefined
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Cast with Photos (Movie includes Best/Worst voting; TV stays series-level) */}
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-rose-400" />
                          <span>{isTV ? 'Elenco da Série' : 'Elenco Principal & Votos'}</span>
                        </h3>
                        {isTV ? (
                          details && details.cast.length > 0 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                              {details.cast.map((person) => (
                                <PersonAvatarCard
                                  key={`cast-${person.id}`}
                                  person={person}
                                  onClick={
                                    onOpenPerson
                                      ? () =>
                                          onOpenPerson(person.id, person.name, person.profilePath)
                                      : undefined
                                  }
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-zinc-500">
                              Informações de elenco indisponíveis para este título.
                            </p>
                          )
                        ) : (
                          <CharacterCastVoting
                            uid={profile.uid}
                            itemKey={effectiveItem.itemKey}
                            scopeKey={buildCharacterVoteScopeKey(effectiveItem.itemKey)}
                            cast={details?.cast || []}
                            emptyMessage="Informações de elenco indisponíveis para este filme."
                            onOpenPerson={onOpenPerson}
                          />
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: SEASONS & EPISODES (TV) */}
          {activeTab === 'seasons' && isTV && (
            <div className="space-y-4">
              {loadingDetails && seasons.length === 0 ? (
                <div className="py-10 flex items-center justify-center text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : seasons.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Nenhuma temporada encontrada para esta série.
                </p>
              ) : (
                <>
                  {/* Season Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    {seasons.map((s) => (
                      <button
                        key={s.seasonNumber}
                        type="button"
                        onClick={() => setSelectedSeasonNum(s.seasonNumber)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                          selectedSeasonNum === s.seasonNumber
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-[#1B1E28] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {s.seasonNumber === 0 ? 'Especiais' : `Temp. ${s.seasonNumber}`}
                        <span className="ml-1.5 opacity-70 font-mono">
                          ({s.episodeCount})
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Season Summary + Mark Whole Season + Forum Link */}
                  {(() => {
                    const summary = seasons.find((s) => s.seasonNumber === selectedSeasonNum);
                    const seasonEpList = activeSeasonDetail?.episodes || [];
                    const watchedSet = new Set(
                      userItem?.watchedEpisodes?.[String(selectedSeasonNum)] || []
                    );
                    const allWatched =
                      seasonEpList.length > 0 &&
                      seasonEpList.every((ep) => watchedSet.has(ep.episodeNumber));

                    const handleToggleWholeSeason = async () => {
                      if (epBusy || seasonEpList.length === 0) return;
                      setEpBusy(true);
                      try {
                        await toggleSeasonWatched(
                          profile.uid,
                          effectiveItem,
                          userItem,
                          selectedSeasonNum,
                          seasonEpList.map((e) => e.episodeNumber),
                          !allWatched
                        );
                      } finally {
                        setEpBusy(false);
                      }
                    };

                    return (
                      <div className="rounded-2xl bg-[#1B1E28] border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-white">
                              {summary?.name || `Temporada ${selectedSeasonNum}`}
                            </h3>
                            {seasonEpList.length > 0 && (
                              <span className="text-xs text-zinc-400 tabular-nums">
                                {watchedSet.size}/{seasonEpList.length} vistos
                              </span>
                            )}
                          </div>
                          {summary?.overview && (
                            <p className="text-xs text-zinc-400 line-clamp-2">
                              {summary.overview}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {seasonEpList.length > 0 && (
                            <button
                              type="button"
                              disabled={epBusy}
                              onClick={handleToggleWholeSeason}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                                allWatched
                                  ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                                  : 'bg-rose-600 hover:bg-rose-500 text-white'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {allWatched ? 'Desmarcar temporada' : 'Marcar temporada toda'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openSeasonForum(selectedSeasonNum)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-[#13151C] hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-rose-400" />
                            <span>Fórum da temporada</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Episodes List */}
                  {loadingSeason && !activeSeasonDetail ? (
                    <div className="py-8 flex items-center justify-center text-zinc-500">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  ) : activeSeasonDetail && activeSeasonDetail.episodes.length > 0 ? (
                    <div className="space-y-2.5">
                      {activeSeasonDetail.episodes.map((ep) => {
                        const stillUrl = getTmdbImageUrl(ep.stillPath, 'w342');
                        const watchedSet = new Set(
                          userItem?.watchedEpisodes?.[String(selectedSeasonNum)] || []
                        );
                        const epWatched = watchedSet.has(ep.episodeNumber);
                        return (
                          <div
                            key={ep.id}
                            className={`rounded-2xl border p-3 flex flex-col sm:flex-row gap-3 items-start transition-colors ${
                              epWatched
                                ? 'bg-[#171A23]/80 border-white/[0.08]'
                                : 'bg-[#1B1E28]/80 border-zinc-800'
                            }`}
                          >
                            {stillUrl && (
                              <img
                                src={stillUrl}
                                alt={ep.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full sm:w-32 aspect-video rounded-xl object-cover shrink-0 bg-zinc-900"
                              />
                            )}
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white">
                                    <span className="font-mono text-rose-400 mr-1.5">
                                      E{String(ep.episodeNumber).padStart(2, '0')}
                                    </span>
                                    {ep.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-zinc-500 flex items-center flex-wrap gap-1.5 mt-0.5">
                                    {ep.airDate && <span>{formatDateBR(ep.airDate)}</span>}
                                    {ep.runtime > 0 && (
                                      <>
                                        <span>·</span>
                                        <span>{ep.runtime}min</span>
                                      </>
                                    )}
                                    {ep.voteAverage > 0 && (
                                      <>
                                        <span>·</span>
                                        <span className="text-amber-400 inline-flex items-center gap-0.5">
                                          <Star className="w-3 h-3 fill-amber-400" />
                                          {ep.voteAverage.toFixed(1)}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div className="flex flex-wrap justify-end gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={epBusy}
                                    onClick={async () => {
                                      setEpBusy(true);
                                      try {
                                        await toggleEpisodeWatched(
                                          profile.uid,
                                          effectiveItem,
                                          userItem,
                                          selectedSeasonNum,
                                          ep.episodeNumber
                                        );
                                      } finally {
                                        setEpBusy(false);
                                      }
                                    }}
                                    className={`min-h-[36px] px-3 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                                      epWatched
                                        ? 'bg-zinc-100 border-zinc-100 text-zinc-950 hover:bg-white'
                                        : 'bg-[#13151C] border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                                    }`}
                                  >
                                    {epWatched ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Circle className="w-3.5 h-3.5 text-zinc-400" />
                                    )}
                                    <span>{epWatched ? 'Visto' : 'Marcar'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openEpisodeCast(selectedSeasonNum, ep.episodeNumber)
                                    }
                                    className="min-h-[36px] px-2.5 rounded-lg bg-[#13151C] hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                                  >
                                    <Users className="w-3 h-3 text-zinc-300" />
                                    <span className="hidden sm:inline">Elenco</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openEpisodeForum(selectedSeasonNum, ep.episodeNumber)
                                    }
                                    className="min-h-[36px] px-2.5 rounded-lg bg-[#13151C] hover:bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                                  >
                                    <MessageSquare className="w-3 h-3 text-rose-400" />
                                    <span className="hidden sm:inline">Fórum</span>
                                  </button>
                                </div>
                              </div>
                              {ep.overview && (
                                <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                                  {ep.overview}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500">
                      Lista de episódios indisponível para esta temporada.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 4: FORUM (Work / Season / Episode) */}
          {activeTab === 'forum' && (
            <div className="space-y-4">
              {isTV && (
                <div className="rounded-2xl bg-[#1B1E28]/60 border border-zinc-800 p-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'work', label: 'Série completa' },
                        { id: 'season', label: 'Por temporada' },
                        { id: 'episode', label: 'Por episódio' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForumScopeType(opt.id)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                          forumScopeType === opt.id
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-[#13151C] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {(forumScopeType === 'season' || forumScopeType === 'episode') &&
                    seasons.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={forumSeasonNum}
                          onChange={(e) => {
                            const sNum = Number(e.target.value);
                            setForumSeasonNum(sNum);
                            setForumEpisodeNum(1);
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-white"
                        >
                          {seasons.map((s) => (
                            <option key={s.seasonNumber} value={s.seasonNumber}>
                              {s.seasonNumber === 0
                                ? 'Especiais'
                                : `Temporada ${s.seasonNumber}`}
                            </option>
                          ))}
                        </select>

                        {forumScopeType === 'episode' && (
                          <select
                            value={forumEpisodeNum}
                            onChange={(e) => setForumEpisodeNum(Number(e.target.value))}
                            className="flex-1 min-w-[180px] min-h-[40px] px-3 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-white"
                          >
                            {forumSeasonDetail && forumSeasonDetail.episodes.length > 0 ? (
                              forumSeasonDetail.episodes.map((ep) => (
                                <option key={ep.id} value={ep.episodeNumber}>
                                  E{String(ep.episodeNumber).padStart(2, '0')} · {ep.name}
                                </option>
                              ))
                            ) : (
                              <option value={forumEpisodeNum}>
                                Carregando episódios...
                              </option>
                            )}
                          </select>
                        )}
                      </div>
                    )}
                </div>
              )}

              <ForumSection
                profile={profile}
                itemKey={effectiveItem.itemKey}
                mediaTitle={effectiveItem.title}
                scopeType={forumScopeType}
                scopeLabel={currentForumLabel}
                seasonNumber={
                  forumScopeType === 'season' || forumScopeType === 'episode'
                    ? forumSeasonNum
                    : undefined
                }
                episodeNumber={
                  forumScopeType === 'episode' ? forumEpisodeNum : undefined
                }
                userRating={userRating > 0 ? userRating : undefined}
                onOpenUser={onOpenUser}
              />
            </div>
          )}
        </div>
      </div>

      {showRecommendModal && (
        <RecommendModal
          profile={profile}
          item={effectiveItem}
          acceptedFriendProfiles={acceptedFriendProfiles}
          acceptedFriendUids={acceptedFriendUids}
          onClose={() => setShowRecommendModal(false)}
          onSent={() => setShowRecommendModal(false)}
        />
      )}
    </div>
  );
};
