import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Eye,
  EyeOff,
  Film,
  Flag,
  Heart,
  Loader2,
  Search,
  Send,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createRecommendation,
  deleteRecommendation,
  subscribeRecommendationLikes,
  subscribeRecommendations,
  toggleRecommendationLike,
} from '../lib/recommendations';
import { discoverMedia, getTmdbImageUrl } from '../lib/tmdbClient';
import {
  acceptFriendRequest,
  DEFAULT_LIST_ID,
  removeFriendship,
  sendFriendRequestByHandle,
} from '../lib/userActions';
import { DEFAULT_FILTERS } from './FilterBar';
import { ReportModal } from './ReportModal';
import type {
  FriendRecommendation,
  Friendship,
  MediaItem,
  PublicProfile,
  RecommendationAudience,
  UserMediaItem,
  UserProfile,
} from '../types';

interface RecommendationsFeedViewProps {
  profile: UserProfile;
  friendships: Friendship[];
  acceptedFriendProfiles: PublicProfile[];
  acceptedFriendUids: string[];
  wantToWatchItems: UserMediaItem[];
  mediaMap: Map<string, UserMediaItem>;
  onOpenDetail: (item: MediaItem) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onOpenUser?: (uid: string) => void;
}

function formatRelativeTime(createdAt?: { seconds: number; nanoseconds: number } | null): string {
  if (!createdAt?.seconds) return 'agora';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - createdAt.seconds);
  if (diffSec < 60) return 'agora';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

const RecommendationCard: React.FC<{
  rec: FriendRecommendation;
  currentUid: string;
  inWantToWatch: boolean;
  onOpenDetail: (item: MediaItem) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onOpenUser?: (uid: string) => void;
  onReport?: (rec: FriendRecommendation) => void;
}> = ({
  rec,
  currentUid,
  inWantToWatch,
  onOpenDetail,
  onToggleWantToWatch,
  onOpenUser,
  onReport,
}) => {
  const [likeUids, setLikeUids] = useState<Set<string>>(new Set());
  const [revealed, setRevealed] = useState(!rec.spoiler);
  const [likeBusy, setLikeBusy] = useState(false);

  useEffect(() => {
    return subscribeRecommendationLikes(rec.id, setLikeUids);
  }, [rec.id]);

  const likedByMe = likeUids.has(currentUid);
  const isAuthor = rec.authorId === currentUid;
  const posterUrl = getTmdbImageUrl(rec.posterPath, 'w342');

  const mediaPayload: MediaItem = {
    itemKey: rec.itemKey,
    tmdbId: rec.tmdbId,
    mediaType: rec.mediaType,
    title: rec.title,
    overview: '',
    posterPath: rec.posterPath || '',
    backdropPath: '',
    voteAverage: rec.voteAverage || 0,
    releaseDate: rec.releaseDate || '',
    runtime: 0,
    numberOfSeasons: 0,
    genreIds: [],
    genres: [],
    providerIds: [],
    providerNames: [],
  };

  const handleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      await toggleRecommendationLike(rec.id, currentUid, likedByMe);
    } finally {
      setLikeBusy(false);
    }
  };

  return (
    <article className="py-5 flex gap-3.5 items-start">
      {/* Author Avatar */}
      <button
        type="button"
        onClick={() => onOpenUser?.(rec.authorId)}
        disabled={!onOpenUser}
        aria-label={`Ver perfil de ${rec.authorName}`}
        className="shrink-0 disabled:cursor-default"
      >
        {rec.authorPhotoURL ? (
          <img
            src={rec.authorPhotoURL}
            alt={rec.authorName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover shrink-0 bg-[#1A1D26]"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#1A1D26] flex items-center justify-center text-sm font-semibold text-zinc-200 shrink-0">
            {rec.authorName.slice(0, 1).toUpperCase()}
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-3">
        {/* Header Line */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap leading-tight">
              <button
                type="button"
                onClick={() => onOpenUser?.(rec.authorId)}
                disabled={!onOpenUser}
                className="text-sm font-semibold text-white hover:text-rose-400 disabled:hover:text-white truncate transition-colors"
              >
                {rec.authorName}
              </button>
              <button
                type="button"
                onClick={() => onOpenUser?.(rec.authorId)}
                disabled={!onOpenUser}
                className="text-xs text-zinc-500 hover:text-zinc-300 disabled:hover:text-zinc-500 transition-colors"
              >
                @{rec.authorHandle}
              </button>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-xs text-zinc-500 tabular-nums">
                {formatRelativeTime(rec.createdAt)}
              </span>
            </div>
            <div className="text-xs text-zinc-400 flex items-center gap-1.5">
              {rec.audienceType === 'direct' ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>
                    {rec.recipientId === currentUid
                      ? 'Indicou para você'
                      : `Indicou para ${rec.recipientName || 'um amigo'}`}
                  </span>
                </>
              ) : (
                <span>Indicou para todos os amigos</span>
              )}
            </div>
          </div>

          {isAuthor ? (
            <button
              type="button"
              onClick={() => deleteRecommendation(rec.id)}
              aria-label="Apagar indicação"
              className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/[0.05] flex items-center justify-center shrink-0 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            onReport && (
              <button
                type="button"
                onClick={() => onReport(rec)}
                aria-label="Denunciar indicação"
                title="Denunciar"
                className="min-h-[34px] min-w-[34px] rounded-lg text-zinc-500 hover:text-amber-300 hover:bg-white/[0.05] flex items-center justify-center shrink-0 transition-colors"
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>

        {/* Editorial Note / Commentary */}
        {rec.note && (
          rec.spoiler && !revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="w-full rounded-xl bg-[#151821] px-3.5 py-2.5 text-xs text-zinc-300 flex items-center justify-center gap-2 hover:bg-[#1E222E] transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-amber-400/90" />
              <span>Comentário com spoiler — tocar para revelar</span>
            </button>
          ) : (
            <p className="text-[15px] text-zinc-100 leading-relaxed whitespace-pre-line break-words">
              {rec.note}
            </p>
          )
        )}

        {/* Featured Media Attachment — strong visual focal point */}
        <div className="rounded-2xl bg-[#13151C] overflow-hidden flex gap-3.5 p-3">
          <button
            type="button"
            onClick={() => onOpenDetail(mediaPayload)}
            className="w-20 sm:w-24 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 shrink-0 group"
          >
            {posterUrl ? (
              <img
                src={posterUrl}
                alt={rec.title}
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

          <div className="min-w-0 flex-1 flex flex-col justify-between gap-2 py-0.5">
            <button
              type="button"
              onClick={() => onOpenDetail(mediaPayload)}
              className="text-left space-y-1 min-w-0 group"
            >
              <h3 className="text-base font-semibold text-white leading-snug line-clamp-2 group-hover:text-rose-400 transition-colors">
                {rec.title}
              </h3>
              <div className="text-xs text-zinc-400 flex items-center gap-1.5 flex-wrap tabular-nums">
                <span>{rec.mediaType === 'tv' ? 'Série' : 'Filme'}</span>
                {rec.releaseDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{rec.releaseDate.slice(0, 4)}</span>
                  </>
                )}
                {rec.voteAverage > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-0.5 text-zinc-200">
                      <Star className="w-3 h-3 fill-amber-400/90 text-amber-400/90" />
                      {rec.voteAverage.toFixed(1)}
                    </span>
                  </>
                )}
              </div>
            </button>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onToggleWantToWatch(mediaPayload)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  inWantToWatch
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-[#1E222E] text-zinc-200 hover:bg-[#272C3A]'
                }`}
              >
                {inWantToWatch ? (
                  <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{inWantToWatch ? 'Em uma lista' : 'Adicionar à lista'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDetail(mediaPayload)}
                className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-zinc-400 hover:text-white transition-colors"
              >
                Detalhes
              </button>
            </div>
          </div>
        </div>

        {/* Quiet Inline Action Footer */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleLike}
            className={`min-h-[32px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              likedByMe ? 'text-rose-400' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Heart className={`w-4 h-4 ${likedByMe ? 'fill-rose-400 text-rose-400' : ''}`} />
            <span className="tabular-nums">{likeUids.size}</span>
            <span>{likeUids.size === 1 ? 'curtida' : 'curtidas'}</span>
          </button>
        </div>
      </div>
    </article>
  );
};

export const RecommendationsFeedView: React.FC<RecommendationsFeedViewProps> = ({
  profile,
  friendships,
  acceptedFriendProfiles,
  acceptedFriendUids,
  wantToWatchItems,
  mediaMap,
  onOpenDetail,
  onToggleWantToWatch,
  onOpenUser,
}) => {
  const [feed, setFeed] = useState<FriendRecommendation[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [filterTab, setFilterTab] = useState<'all' | 'direct' | 'mine'>('all');
  const [reportTarget, setReportTarget] = useState<FriendRecommendation | null>(null);

  // Composer state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [audienceType, setAudienceType] = useState<RecommendationAudience>('all_friends');
  const [recipientUid, setRecipientUid] = useState<string>('');
  const [note, setNote] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // Add friend state
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [friendHandleInput, setFriendHandleInput] = useState('');
  const [friendStatusMsg, setFriendStatusMsg] = useState<string | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);

  useEffect(() => {
    setLoadingFeed(true);
    return subscribeRecommendations(profile.uid, (rows) => {
      setFeed(rows);
      setLoadingFeed(false);
    });
  }, [profile.uid]);

  useEffect(() => {
    if (!recipientUid && acceptedFriendProfiles[0]) {
      setRecipientUid(acceptedFriendProfiles[0].uid);
    }
  }, [acceptedFriendProfiles, recipientUid]);

  // Debounced TMDB search for picking a title to recommend
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || selectedItem) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await discoverMedia(
          { ...DEFAULT_FILTERS, query: q },
          profile.streamingIds,
          1
        );
        setSearchResults(res.results.slice(0, 6));
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedItem, profile.streamingIds]);

  const pendingIncoming = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === profile.uid
  );

  const unblockedFeed = useMemo(() => {
    const blocked = new Set(profile.blockedUids || []);
    return feed.filter((r) => !blocked.has(r.authorId));
  }, [feed, profile.blockedUids]);

  const visibleFeed = useMemo(() => {
    if (filterTab === 'direct') {
      return unblockedFeed.filter(
        (r) => r.audienceType === 'direct' && r.recipientId === profile.uid
      );
    }
    if (filterTab === 'mine') {
      return unblockedFeed.filter((r) => r.authorId === profile.uid);
    }
    return unblockedFeed;
  }, [unblockedFeed, filterTab, profile.uid]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || posting) return;
    setPostError(null);
    setPosting(true);
    try {
      const recipient =
        audienceType === 'direct'
          ? acceptedFriendProfiles.find((f) => f.uid === recipientUid)
          : undefined;

      await createRecommendation({
        profile,
        item: selectedItem,
        audienceType,
        recipient,
        acceptedFriendUids,
        note,
        spoiler,
      });
      setSelectedItem(null);
      setSearchQuery('');
      setNote('');
      setSpoiler(false);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Erro ao publicar indicação.');
    } finally {
      setPosting(false);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendHandleInput.trim() || friendBusy) return;
    setFriendBusy(true);
    setFriendStatusMsg(null);
    try {
      const target = await sendFriendRequestByHandle(profile, friendHandleInput);
      setFriendStatusMsg(`Convite enviado para ${target.displayName} (@${target.handle}).`);
      setFriendHandleInput('');
    } catch (err) {
      setFriendStatusMsg(err instanceof Error ? err.message : 'Erro ao enviar convite.');
    } finally {
      setFriendBusy(false);
    }
  };

  return (
    <section className="space-y-5 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
            Feed de Indicações
          </h1>
          <p className="text-sm text-zinc-400">
            Recomendações entre amigos em tempo real.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddFriend((v) => !v)}
          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            showAddFriend
              ? 'bg-zinc-100 text-zinc-950'
              : 'bg-[#151821] hover:bg-[#1E222E] text-zinc-200'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Adicionar amigo</span>
        </button>
      </div>

      {/* Quick Add Friend Drawer */}
      {(showAddFriend || pendingIncoming.length > 0) && (
        <div className="rounded-2xl bg-[#13151C] p-4 space-y-3.5">
          {pendingIncoming.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-400">
                Convites recebidos ({pendingIncoming.length})
              </div>
              {pendingIncoming.map((f) => (
                <div
                  key={f.id}
                  className="py-2 flex items-center justify-between gap-2 border-b border-white/[0.06] last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {f.requesterName || 'Usuário'}
                    </div>
                    <div className="text-xs text-zinc-500 truncate">
                      @{f.requesterHandle || f.requesterId.slice(0, 8)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        acceptFriendRequest(
                          profile.uid,
                          profile.displayName,
                          f,
                          wantToWatchItems,
                          acceptedFriendUids
                        )
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors"
                    >
                      Aceitar
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFriendship(f.id)}
                      aria-label="Recusar convite"
                      className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1A1D26] text-zinc-400 hover:text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showAddFriend && (
            <form onSubmit={handleAddFriend} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={friendHandleInput}
                  onChange={(e) => setFriendHandleInput(e.target.value)}
                  placeholder="@usuario do amigo..."
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={!friendHandleInput.trim() || friendBusy}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                >
                  Convidar
                </button>
              </div>
              <div className="text-xs text-zinc-500 flex items-center justify-between gap-2">
                <span>Seu @usuário: @{profile.handle}</span>
                <span>{acceptedFriendProfiles.length} amigos</span>
              </div>
              {friendStatusMsg && (
                <p className="text-xs text-zinc-300">{friendStatusMsg}</p>
              )}
            </form>
          )}
        </div>
      )}

      {/* Editorial Composer blending seamlessly with the timeline */}
      <form
        onSubmit={handlePublish}
        className="flex gap-3.5 pb-5 border-b border-white/[0.08]"
      >
        {profile.photoURL ? (
          <img
            src={profile.photoURL}
            alt={profile.displayName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover shrink-0 bg-[#1A1D26] hidden sm:block"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-[#1A1D26] hidden sm:flex items-center justify-center text-sm font-semibold text-zinc-200 shrink-0">
            {profile.displayName.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-3">
          {selectedItem ? (
            <div className="rounded-xl bg-[#13151C] p-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {getTmdbImageUrl(selectedItem.posterPath, 'w185') ? (
                  <img
                    src={getTmdbImageUrl(selectedItem.posterPath, 'w185')}
                    alt={selectedItem.title}
                    referrerPolicy="no-referrer"
                    className="w-11 aspect-[2/3] rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-11 aspect-[2/3] rounded-lg bg-[#1A1D26] flex items-center justify-center shrink-0">
                    <Film className="w-4 h-4 text-zinc-500" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {selectedItem.title}
                  </div>
                  <div className="text-xs text-zinc-400 tabular-nums">
                    {selectedItem.mediaType === 'tv' ? 'Série' : 'Filme'}
                    {selectedItem.releaseDate ? ` · ${selectedItem.releaseDate.slice(0, 4)}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Trocar título"
                className="min-h-[34px] min-w-[34px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Escolha um filme ou série para indicar..."
                className="w-full min-h-[42px] pl-10 pr-9 rounded-xl bg-[#13151C] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
              {searching && (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
              )}

              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-20 rounded-xl bg-[#181B24] border border-white/[0.08] shadow-2xl overflow-hidden divide-y divide-white/[0.05]">
                  {searchResults.map((hit) => (
                    <button
                      key={hit.itemKey}
                      type="button"
                      onClick={() => {
                        setSelectedItem(hit);
                        setSearchResults([]);
                        setSearchQuery('');
                      }}
                      className="w-full p-2.5 flex items-center gap-3 text-left hover:bg-white/[0.05] transition-colors"
                    >
                      {getTmdbImageUrl(hit.posterPath, 'w185') ? (
                        <img
                          src={getTmdbImageUrl(hit.posterPath, 'w185')}
                          alt={hit.title}
                          referrerPolicy="no-referrer"
                          className="w-8 aspect-[2/3] rounded object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-8 aspect-[2/3] rounded bg-[#1A1D26] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {hit.title}
                        </div>
                        <div className="text-xs text-zinc-400 tabular-nums">
                          {hit.mediaType === 'tv' ? 'Série' : 'Filme'}
                          {hit.releaseDate ? ` · ${hit.releaseDate.slice(0, 4)}` : ''}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Por que seus amigos deveriam ver isso?"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#13151C] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={audienceType === 'all_friends' ? 'all_friends' : recipientUid}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'all_friends') {
                    setAudienceType('all_friends');
                  } else {
                    setAudienceType('direct');
                    setRecipientUid(val);
                  }
                }}
                className="min-h-[36px] px-3 rounded-lg bg-[#151821] text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-rose-500"
              >
                <option value="all_friends">Todos os amigos ({acceptedFriendProfiles.length})</option>
                {acceptedFriendProfiles.map((fp) => (
                  <option key={fp.uid} value={fp.uid}>
                    Só para {fp.displayName} (@{fp.handle})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSpoiler((v) => !v)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  spoiler
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#151821]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Spoiler</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={!selectedItem || posting}
              className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
            >
              {posting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Publicar</span>
            </button>
          </div>

          {postError && <p className="text-xs text-rose-400">{postError}</p>}
        </div>
      </form>

      {/* Filter Tabs — clean underline navigation */}
      <div className="flex items-center gap-5 border-b border-white/[0.06]">
        {(
          [
            { id: 'all', label: 'Todos', count: unblockedFeed.length },
            {
              id: 'direct',
              label: 'Para mim',
              count: unblockedFeed.filter((r) => r.audienceType === 'direct' && r.recipientId === profile.uid).length,
            },
            {
              id: 'mine',
              label: 'Minhas',
              count: unblockedFeed.filter((r) => r.authorId === profile.uid).length,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterTab(tab.id)}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              filterTab === tab.id
                ? 'border-rose-500 text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>{tab.label}</span>
            <span className="text-xs text-zinc-500 tabular-nums">{tab.count}</span>
          </button>
        ))}
      </div>

      {/* Feed Timeline — hairline dividers, zero card-box clutter */}
      {loadingFeed ? (
        <div className="divide-y divide-white/[0.06]">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="py-5 flex gap-3.5 animate-pulse">
              <div className="w-10 h-10 rounded-full bg-[#151821] shrink-0" />
              <div className="flex-1 space-y-3">
                <div className="h-3.5 w-40 rounded bg-[#151821]" />
                <div className="h-3.5 w-3/4 rounded bg-[#151821]" />
                <div className="rounded-2xl bg-[#13151C] p-3 flex gap-3.5">
                  <div className="w-20 aspect-[2/3] rounded-xl bg-[#1A1D26] shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-4 w-2/3 rounded bg-[#1A1D26]" />
                    <div className="h-3 w-1/3 rounded bg-[#1A1D26]" />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : visibleFeed.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <Users className="w-8 h-8 text-zinc-600 mx-auto" />
          <h3 className="text-sm font-semibold text-white">Nenhuma indicação por aqui ainda</h3>
          <p className="text-xs text-zinc-400">
            Busque um filme ou série acima e publique sua primeira indicação para seus amigos.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
          {visibleFeed.map((rec) => (
            <RecommendationCard
              key={rec.id}
              rec={rec}
              currentUid={profile.uid}
              inWantToWatch={Boolean(mediaMap.get(rec.itemKey)?.listIds.includes(DEFAULT_LIST_ID))}
              onOpenDetail={onOpenDetail}
              onToggleWantToWatch={onToggleWantToWatch}
              onOpenUser={onOpenUser}
              onReport={setReportTarget}
            />
          ))}
        </div>
      )}

      {reportTarget && (
        <ReportModal
          reporterUid={profile.uid}
          targetType="recommendation"
          targetId={reportTarget.id}
          targetAuthorUid={reportTarget.authorId}
          label={`Indicação de ${reportTarget.authorName}: ${reportTarget.title}`}
          onClose={() => setReportTarget(null)}
        />
      )}
    </section>
  );
};
