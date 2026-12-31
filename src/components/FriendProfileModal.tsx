import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Film,
  Flag,
  Loader2,
  Lock,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { toggleBlockedUser } from '../lib/moderation';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import { removeFriendship, sendFriendRequestByHandle } from '../lib/userActions';
import { ReportModal } from './ReportModal';
import type {
  Friendship,
  MediaItem,
  PublicProfile,
  UserMediaItem,
  UserProfile,
} from '../types';

interface FriendProfileModalProps {
  targetUid: string;
  currentUser: UserProfile;
  myMediaItems: UserMediaItem[];
  friendships: Friendship[];
  onClose: () => void;
  onOpenDetail: (item: MediaItem) => void;
}

export const FriendProfileModal: React.FC<FriendProfileModalProps> = ({
  targetUid,
  currentUser,
  myMediaItems,
  friendships,
  onClose,
  onOpenDetail,
}) => {
  const [peer, setPeer] = useState<PublicProfile | null>(null);
  const [commonItems, setCommonItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);

  const friendship = useMemo(
    () =>
      friendships.find(
        (f) => f.requesterId === targetUid || f.recipientId === targetUid
      ),
    [friendships, targetUid]
  );
  const isFriend = friendship?.status === 'accepted';
  const isBlocked = (currentUser.blockedUids || []).includes(targetUid);
  const isSelf = targetUid === currentUser.uid;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      getDoc(doc(db, 'publicProfiles', targetUid)),
      getDocs(
        query(
          collection(db, 'sharedWantToWatch'),
          where('allowedViewerIds', 'array-contains', currentUser.uid)
        )
      ).catch(() => null),
    ])
      .then(([profSnap, sharedSnap]) => {
        if (cancelled) return;
        if (profSnap.exists()) {
          setPeer(profSnap.data() as PublicProfile);
        }
        if (sharedSnap) {
          const myKeys = new Set(
            myMediaItems.filter((i) => i.listIds.length > 0).map((i) => i.itemKey)
          );
          const shared: MediaItem[] = [];
          sharedSnap.forEach((docSnap) => {
            const data = docSnap.data() as MediaItem & { ownerId: string };
            if (data.ownerId === targetUid && myKeys.has(data.itemKey)) {
              shared.push(data);
            }
          });
          setCommonItems(shared.slice(0, 12));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetUid, currentUser.uid, myMediaItems]);

  const compatibility = useMemo(() => {
    if (!peer) return 0;
    const myGenres = new Set<string>();
    for (const item of myMediaItems.filter((i) => i.watched)) {
      for (const g of item.genres || []) myGenres.add(g.toLowerCase());
    }
    const peerGenres = (peer.topGenres || []).map((g) => g.toLowerCase());
    let genreHits = 0;
    for (const g of peerGenres) {
      if (myGenres.has(g)) genreHits += 1;
    }
    const genreScore = peerGenres.length > 0 ? genreHits / peerGenres.length : 0.4;

    const myStreamings = new Set(currentUser.streamingIds || []);
    const peerStreamings = peer.streamingIds || [];
    let streamHits = 0;
    for (const s of peerStreamings) {
      if (myStreamings.has(s)) streamHits += 1;
    }
    const streamScore =
      peerStreamings.length > 0 ? streamHits / Math.max(peerStreamings.length, 1) : 0.3;

    const myFavKeys = new Set((currentUser.favoriteItems || []).map((f) => f.itemKey));
    const favHits = (peer.favoriteItems || []).filter((f) => myFavKeys.has(f.itemKey)).length;
    const commonBoost = Math.min(0.25, commonItems.length * 0.05 + favHits * 0.1);

    return Math.min(99, Math.max(15, Math.round((genreScore * 0.55 + streamScore * 0.25 + commonBoost) * 100)));
  }, [peer, myMediaItems, currentUser, commonItems.length]);

  const isRestricted = Boolean(
    peer && peer.privacyLevel === 'friends' && !isFriend && !isSelf
  );

  const handleAddFriend = async () => {
    if (!peer) return;
    setBusy(true);
    setFeedback(null);
    try {
      await sendFriendRequestByHandle(currentUser, peer.handle);
      setFeedback(`Convite enviado para @${peer.handle}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao enviar convite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!friendship) return;
    setBusy(true);
    try {
      await removeFriendship(friendship.id);
      setFeedback('Amizade removida.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlock = async () => {
    setBusy(true);
    try {
      await toggleBlockedUser(currentUser.uid, currentUser.blockedUids || [], targetUid);
      setFeedback(isBlocked ? 'Usuário desbloqueado.' : 'Usuário bloqueado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] bg-[#13151C] sm:rounded-3xl rounded-t-3xl border border-white/[0.08] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Perfil</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil"
            className="min-h-[36px] min-w-[36px] rounded-full hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="py-12 flex items-center justify-center text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : !peer ? (
            <p className="text-sm text-zinc-400 text-center py-8">
              Perfil não encontrado.
            </p>
          ) : (
            <>
              <div className="flex items-start gap-4">
                {peer.photoURL ? (
                  <img
                    src={peer.photoURL}
                    alt={peer.displayName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover bg-[#1A1D26] shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#1A1D26] flex items-center justify-center text-xl font-bold text-zinc-200 shrink-0">
                    {peer.displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-lg font-bold text-white truncate">
                    {peer.displayName}
                  </h3>
                  <p className="text-xs text-zinc-400">@{peer.handle}</p>
                  {!isRestricted && peer.bio && (
                    <p className="text-xs text-zinc-300 leading-relaxed pt-1">
                      {peer.bio}
                    </p>
                  )}
                </div>
              </div>

              {!isSelf && (
                <div className="flex flex-wrap items-center gap-2">
                  {isFriend ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRemoveFriend}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-rose-400" />
                      <span>Amigos</span>
                    </button>
                  ) : friendship ? (
                    <span className="min-h-[38px] px-3.5 rounded-xl bg-[#1A1D26] text-xs font-medium text-zinc-400 inline-flex items-center">
                      Convite pendente
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleAddFriend}
                      className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Adicionar amigo</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleToggleBlock}
                    className="min-h-[38px] px-3 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{isBlocked ? 'Desbloquear' : 'Bloquear'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReport(true)}
                    className="min-h-[38px] px-3 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-400 hover:text-rose-400 inline-flex items-center gap-1.5"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Denunciar</span>
                  </button>
                </div>
              )}

              {feedback && <p className="text-xs text-zinc-300">{feedback}</p>}

              {isRestricted ? (
                <div className="rounded-2xl bg-[#1A1D26] p-6 text-center space-y-2">
                  <Lock className="w-6 h-6 text-zinc-500 mx-auto" />
                  <p className="text-sm font-medium text-zinc-200">Perfil privado</p>
                  <p className="text-xs text-zinc-400">
                    Apenas amigos aceitos podem ver os detalhes deste perfil.
                  </p>
                </div>
              ) : (
                <>
                  {/* Stats + Taste Affinity */}
                  <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/[0.06]">
                    <div>
                      <div className="text-xs text-zinc-400">Afinidade</div>
                      <div className="text-lg font-bold text-rose-400 tabular-nums">
                        {isSelf ? '100%' : `${compatibility}%`}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400">Assistidos</div>
                      <div className="text-lg font-semibold text-white tabular-nums">
                        {peer.watchedCount ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400">Tempo</div>
                      <div className="text-lg font-semibold text-white tabular-nums">
                        {peer.totalHours ?? 0}h
                      </div>
                    </div>
                  </div>

                  {/* Top 3 Favorites */}
                  {peer.favoriteItems && peer.favoriteItems.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                      <h4 className="text-xs font-semibold text-zinc-400">
                        Top 3 Favoritas
                      </h4>
                      <div className="grid grid-cols-3 gap-2.5">
                        {peer.favoriteItems.map((fav) => (
                          <button
                            key={fav.itemKey}
                            type="button"
                            onClick={() => {
                              onOpenDetail({
                                itemKey: fav.itemKey,
                                tmdbId: fav.tmdbId,
                                mediaType: fav.mediaType,
                                title: fav.title,
                                overview: '',
                                posterPath: fav.posterPath,
                                backdropPath: '',
                                voteAverage: 0,
                                releaseDate: '',
                                runtime: 0,
                                numberOfSeasons: 0,
                                genreIds: [],
                                genres: [],
                                providerIds: [],
                                providerNames: [],
                              });
                              onClose();
                            }}
                            className="text-left space-y-1 group"
                          >
                            <div className="aspect-[2/3] rounded-xl overflow-hidden bg-[#1A1D26]">
                              {getTmdbImageUrl(fav.posterPath, 'w342') ? (
                                <img
                                  src={getTmdbImageUrl(fav.posterPath, 'w342')}
                                  alt={fav.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-zinc-600">
                                  <Film className="w-5 h-5" />
                                </div>
                              )}
                            </div>
                            <p className="text-[11px] font-medium text-zinc-200 line-clamp-1">
                              {fav.title}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Common Want-to-Watch */}
                  {!isSelf && commonItems.length > 0 && (
                    <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                      <h4 className="text-xs font-semibold text-zinc-400">
                        Em comum para ver ({commonItems.length})
                      </h4>
                      <div className="grid grid-cols-4 gap-2">
                        {commonItems.slice(0, 8).map((item) => (
                          <button
                            key={item.itemKey}
                            type="button"
                            onClick={() => {
                              onOpenDetail(item);
                              onClose();
                            }}
                            className="text-left group space-y-1"
                          >
                            <div className="aspect-[2/3] rounded-lg overflow-hidden bg-[#1A1D26]">
                              {getTmdbImageUrl(item.posterPath, 'w185') && (
                                <img
                                  src={getTmdbImageUrl(item.posterPath, 'w185')}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform"
                                />
                              )}
                            </div>
                            <p className="text-[10px] text-zinc-300 line-clamp-1">
                              {item.title}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {showReport && peer && (
        <ReportModal
          reporterUid={currentUser.uid}
          targetType="user"
          targetId={peer.uid}
          targetAuthorUid={peer.uid}
          label={`@${peer.handle}`}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
};
