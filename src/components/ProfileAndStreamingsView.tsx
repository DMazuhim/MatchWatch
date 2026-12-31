import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Calendar,
  Camera,
  Check,
  Copy,
  Download,
  Film,
  Loader2,
  LogOut,
  Plus,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { toggleBlockedUser } from '../lib/moderation';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import {
  acceptFriendRequest,
  deleteUserAccountData,
  processAvatarFile,
  removeFriendship,
  sendFriendRequestByHandle,
  updateDisplayNameAndHandle,
  updateFavoriteItems,
  updatePrivacySettings,
  updateProfilePhoto,
  updateUserStreamings,
} from '../lib/userActions';
import { FavoritePickerModal } from './FavoritePickerModal';
import { PWAInstallButton } from './PWAInstallButton';
import { StreamingPicker } from './StreamingPicker';
import { TvTimeImportModal } from './TvTimeImportModal';
import type {
  FavoriteMediaRef,
  Friendship,
  InvitePolicy,
  MediaItem,
  PrivacyLevel,
  PublicProfile,
  UserList,
  UserMediaItem,
  UserProfile,
  WatchProvider,
} from '../types';

interface ProfileAndStreamingsViewProps {
  profile: UserProfile;
  providers: WatchProvider[];
  lists?: UserList[];
  mediaItems: UserMediaItem[];
  friendships: Friendship[];
  acceptedFriendProfiles: PublicProfile[];
  acceptedFriendUids: string[];
  wantToWatchItems: UserMediaItem[];
  onOpenDetail: (item: MediaItem) => void;
  onOpenWrapped?: () => void;
  onOpenUser?: (uid: string) => void;
  onLogout: () => Promise<void>;
}

function formatHoursMinutes(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '0h';
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}min`;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export const ProfileAndStreamingsView: React.FC<ProfileAndStreamingsViewProps> = ({
  profile,
  providers,
  lists = [],
  mediaItems,
  friendships,
  acceptedFriendProfiles,
  acceptedFriendUids,
  wantToWatchItems,
  onOpenDetail,
  onOpenWrapped,
  onOpenUser,
  onLogout,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio || '');
  const [editingAccount, setEditingAccount] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [pickerSlotIndex, setPickerSlotIndex] = useState<number | null>(null);
  const [favBusy, setFavBusy] = useState(false);

  const [friendHandleInput, setFriendHandleInput] = useState('');
  const [friendStatusMsg, setFriendStatusMsg] = useState<string | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  const [showTvTimeImport, setShowTvTimeImport] = useState(false);

  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyMsg, setPrivacyMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setBio(profile.bio || '');
  }, [profile.displayName, profile.handle, profile.bio]);

  const watchStats = useMemo(() => {
    const watched = mediaItems.filter((i) => i.watched);
    const movies = watched.filter((i) => i.mediaType === 'movie');
    const series = watched.filter((i) => i.mediaType === 'tv');
    const movieMinutes = movies.reduce((acc, i) => acc + (i.runtime || 0), 0);
    const tvMinutes = series.reduce((acc, i) => {
      const epRuntime = i.runtime || 0;
      const epCount = i.watchedEpisodesCount && i.watchedEpisodesCount > 0 ? i.watchedEpisodesCount : 1;
      return acc + epRuntime * epCount;
    }, 0);
    return {
      totalCount: watched.length,
      totalMinutes: movieMinutes + tvMinutes,
      movieCount: movies.length,
      movieMinutes,
      tvCount: series.length,
      tvMinutes,
    };
  }, [mediaItems]);

  const mediaMap = useMemo(() => {
    const map = new Map<string, UserMediaItem>();
    for (const m of mediaItems) map.set(m.itemKey, m);
    return map;
  }, [mediaItems]);

  const favorites = profile.favoriteItems || [];

  const pendingIncoming = friendships.filter(
    (f) => f.status === 'pending' && f.recipientId === profile.uid
  );
  const pendingOutgoing = friendships.filter(
    (f) => f.status === 'pending' && f.requesterId === profile.uid
  );

  const handleToggleStreaming = async (providerId: number) => {
    const exists = profile.streamingIds.includes(providerId);
    const next = exists
      ? profile.streamingIds.filter((id) => id !== providerId)
      : [...profile.streamingIds, providerId];
    await updateUserStreamings(profile.uid, profile, next);
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const dataUrl = await processAvatarFile(file);
      await updateProfilePhoto(profile.uid, dataUrl);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Erro ao atualizar foto.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      await updateProfilePhoto(profile.uid, '');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Erro ao remover foto.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await updateDisplayNameAndHandle(profile.uid, profile.handle, displayName, handle, bio);
      setProfileMsg('Perfil atualizado.');
      setEditingAccount(false);
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Erro ao atualizar perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelectFavorite = async (fav: FavoriteMediaRef) => {
    if (pickerSlotIndex === null) return;
    setFavBusy(true);
    try {
      const next = [...favorites];
      if (pickerSlotIndex < next.length) {
        next[pickerSlotIndex] = fav;
      } else {
        next.push(fav);
      }
      await updateFavoriteItems(profile.uid, next.slice(0, 3));
    } finally {
      setFavBusy(false);
    }
  };

  const handleRemoveFavorite = async (itemKey: string) => {
    setFavBusy(true);
    try {
      const next = favorites.filter((f) => f.itemKey !== itemKey);
      await updateFavoriteItems(profile.uid, next);
    } finally {
      setFavBusy(false);
    }
  };

  const handleOpenFavorite = (fav: FavoriteMediaRef) => {
    const existing = mediaItems.find((i) => i.itemKey === fav.itemKey);
    if (existing) {
      onOpenDetail(existing);
      return;
    }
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
  };

  const handleCopyHandle = async () => {
    await navigator.clipboard.writeText(`@${profile.handle}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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

  const handlePrivacyChange = async (
    nextPrivacy: PrivacyLevel,
    nextInvites: InvitePolicy
  ) => {
    setPrivacyBusy(true);
    setPrivacyMsg(null);
    try {
      await updatePrivacySettings(profile.uid, nextPrivacy, nextInvites);
      setPrivacyMsg('Preferências de privacidade salvas.');
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Erro ao salvar privacidade.');
    } finally {
      setPrivacyBusy(false);
    }
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: {
        displayName: profile.displayName,
        handle: profile.handle,
        bio: profile.bio || '',
        streamingIds: profile.streamingIds,
        favoriteItems: profile.favoriteItems || [],
        privacyLevel: profile.privacyLevel || 'public',
        allowInvitesFrom: profile.allowInvitesFrom || 'everyone',
      },
      lists: lists.map((l) => ({ id: l.id, name: l.name })),
      mediaItems: mediaItems.map((m) => ({
        itemKey: m.itemKey,
        title: m.title,
        mediaType: m.mediaType,
        watched: m.watched,
        userRating: m.userRating ?? null,
        listIds: m.listIds,
        runtime: m.runtime,
        watchedEpisodesCount: m.watchedEpisodesCount || 0,
        watchedEpisodes: m.watchedEpisodes || {},
      })),
    };
    triggerDownload(
      `cinematch-${profile.handle || 'dados'}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const esc = (val: string | number | boolean | undefined | null) => {
      const s = String(val ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = [
      'itemKey',
      'tipo',
      'titulo',
      'assistido',
      'nota_pessoal',
      'nota_tmdb',
      'duracao_min',
      'episodios_vistos',
      'listas',
    ].join(',');
    const rows = mediaItems.map((m) =>
      [
        esc(m.itemKey),
        esc(m.mediaType === 'tv' ? 'serie' : 'filme'),
        esc(m.title),
        esc(m.watched ? 'sim' : 'nao'),
        esc(m.userRating ?? ''),
        esc(m.voteAverage ?? ''),
        esc(m.runtime ?? ''),
        esc(m.watchedEpisodesCount ?? 0),
        esc((m.listIds || []).join('|')),
      ].join(',')
    );
    triggerDownload(
      `cinematch-${profile.handle || 'dados'}.csv`,
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const handleDeleteAccount = async () => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setPrivacyMsg(null);
    try {
      await deleteUserAccountData(profile.uid, mediaItems, lists);
      await onLogout();
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Erro ao excluir dados da conta.');
      setDeleteBusy(false);
    }
  };

  return (
    <section className="space-y-5 max-w-5xl">
      {/* Hidden avatar file input */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleAvatarSelected}
        className="hidden"
      />

      {/* Section 1: Profile Hero (Avatar, Bio, Watch Hours) */}
      <div className="pb-6 border-b border-white/[0.07] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {/* Editable Avatar */}
            <div className="relative shrink-0">
              {profile.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-zinc-700"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-rose-600/20 border-2 border-rose-500/40 flex items-center justify-center text-rose-300 text-xl font-bold">
                  {profile.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}

              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarBusy}
                aria-label="Trocar foto de perfil"
                className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 border-2 border-[#13151C] text-white flex items-center justify-center shadow-lg transition-colors"
              >
                {avatarBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-lg sm:text-xl font-bold text-white leading-tight truncate">
                {profile.displayName}
              </h1>
              <div className="flex items-center flex-wrap gap-2">
                <span className="text-xs text-zinc-400">@{profile.handle}</span>
              </div>
              {profile.bio ? (
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pt-1 whitespace-pre-line">
                  {profile.bio}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingAccount(true)}
                  className="text-xs text-zinc-500 hover:text-rose-400 pt-0.5"
                >
                  + Adicionar uma bio sobre seus gostos
                </button>
              )}
              {avatarError && <p className="text-xs text-rose-400 pt-1">{avatarError}</p>}
            </div>
          </div>

        <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyHandle}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] border border-white/[0.06] text-xs font-medium text-zinc-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copiado' : 'Copiar @'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileMsg(null);
                setEditingAccount((v) => !v);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] border border-white/[0.06] text-xs font-medium text-zinc-200 whitespace-nowrap transition-colors"
            >
              {editingAccount ? 'Fechar' : 'Editar perfil'}
            </button>
          </div>
        </div>

        {/* Watch Hours Stats — clean unboxed typography */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-5 border-t border-white/[0.06]">
          <div className="grid grid-cols-3 gap-6 sm:gap-10">
            <div className="space-y-0.5">
              <div className="text-xs text-zinc-400">Tempo total</div>
              <div className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight">
                {formatHoursMinutes(watchStats.totalMinutes)}
              </div>
              <div className="text-xs text-zinc-500 tabular-nums">
                {watchStats.totalCount} {watchStats.totalCount === 1 ? 'obra' : 'obras'}
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-xs text-zinc-400">Filmes</div>
              <div className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight">
                {formatHoursMinutes(watchStats.movieMinutes)}
              </div>
              <div className="text-xs text-zinc-500 tabular-nums">
                {watchStats.movieCount} {watchStats.movieCount === 1 ? 'filme' : 'filmes'}
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-xs text-zinc-400">Séries</div>
              <div className="text-lg sm:text-xl font-semibold text-white tabular-nums tracking-tight">
                {formatHoursMinutes(watchStats.tvMinutes)}
              </div>
              <div className="text-xs text-zinc-500 tabular-nums">
                {watchStats.tvCount} {watchStats.tvCount === 1 ? 'série' : 'séries'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {onOpenWrapped && watchStats.totalCount > 0 && (
              <button
                type="button"
                onClick={onOpenWrapped}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Resumo {new Date().getFullYear()}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTvTimeImport(true)}
              className="min-h-[40px] px-4 rounded-xl bg-[#151821] hover:bg-[#1E222E] border border-white/[0.06] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-rose-400" />
              <span>Importar TV Time (CSV)</span>
            </button>
          </div>
        </div>

        {/* Inline Edit Form (Name, Handle, Bio) */}
        {editingAccount && (
          <form onSubmit={handleSaveProfile} className="space-y-3 pt-4 border-t border-zinc-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 block">Nome de exibição</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1B1E28] border border-zinc-800 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400 block">Seu @usuário</label>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) =>
                    setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  maxLength={32}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#1B1E28] border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="text-zinc-400">Bio</label>
                <span className="font-mono text-zinc-500">{bio.length}/280</span>
              </div>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={280}
                rows={3}
                placeholder="Conte seus gêneros preferidos, diretores ou o que você está maratonando..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1B1E28] border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 resize-none"
              />
            </div>

            {profileMsg && <p className="text-xs text-zinc-300">{profileMsg}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                >
                  {savingProfile ? 'Salvando...' : 'Salvar alterações'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAccount(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-300"
                >
                  Cancelar
                </button>
              </div>
              {profile.photoURL && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  disabled={avatarBusy}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-rose-400 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remover foto</span>
                </button>
              )}
            </div>
          </form>
        )}

        {!editingAccount && profileMsg && (
          <p className="text-xs text-zinc-300">{profileMsg}</p>
        )}
      </div>

      {/* Section 2: Top 3 Favorite Works — compact inviting layout when empty */}
      <div className="pb-6 border-b border-white/[0.07] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-white">
              Top 3 Obras Favoritas
            </h2>
            <span className="text-xs text-zinc-500 tabular-nums">
              {favorites.length}/3
            </span>
          </div>
          {favorites.length > 0 && favorites.length < 3 && (
            <button
              type="button"
              disabled={favBusy}
              onClick={() => setPickerSlotIndex(favorites.length)}
              className="text-xs font-medium text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          )}
        </div>

        {favorites.length === 0 ? (
          <div className="rounded-xl bg-[#13151C] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Destaque até 3 filmes ou séries que melhor representam seu gosto.
            </p>
            <button
              type="button"
              disabled={favBusy}
              onClick={() => setPickerSlotIndex(0)}
              className="min-h-[38px] px-4 rounded-lg bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-rose-400" />
              <span>Escolher favorita</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3 max-w-md">
            {favorites.map((fav) => {
              const posterUrl = getTmdbImageUrl(fav.posterPath, 'w342');
              return (
                <div key={fav.itemKey} className="relative group space-y-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenFavorite(fav)}
                    className="w-full aspect-[2/3] rounded-xl overflow-hidden bg-[#151821] block"
                  >
                    {posterUrl ? (
                      <img
                        src={posterUrl}
                        alt={fav.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-600">
                        <Film className="w-6 h-6" />
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(fav.itemKey)}
                    aria-label={`Remover ${fav.title} dos favoritos`}
                    className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <p className="text-xs font-medium text-zinc-200 line-clamp-1">
                    {fav.title}
                  </p>
                </div>
              );
            })}
            {favorites.length < 3 && (
              <button
                type="button"
                disabled={favBusy}
                onClick={() => setPickerSlotIndex(favorites.length)}
                className="aspect-[2/3] rounded-xl bg-[#13151C] hover:bg-[#1A1D26] flex flex-col items-center justify-center gap-1.5 text-zinc-400 hover:text-white transition-colors p-2"
              >
                <Plus className="w-5 h-5" />
                <span className="text-xs font-medium">Adicionar</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Section 3: Searchable Streaming Services */}
      <div className="pb-6 border-b border-white/[0.07]">
        <StreamingPicker
          providers={providers}
          selectedIds={profile.streamingIds}
          onToggle={handleToggleStreaming}
          label="Streamings"
          placeholder="Buscar streaming (ex: Netflix, Prime, Max)..."
        />
      </div>

      {/* Section 4: Friends */}
      <div className="pb-6 border-b border-white/[0.07] space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-white">
            Amigos
          </h2>
          <p className="text-xs text-zinc-400">
            Convide pelo @usuário para o Feed e para juntar as listas no Match em Grupo.
          </p>
        </div>

        <form onSubmit={handleAddFriend} className="flex gap-2">
          <input
            type="text"
            value={friendHandleInput}
            onChange={(e) => setFriendHandleInput(e.target.value)}
            placeholder="@usuario do amigo..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#151821] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
          />
          <button
            type="submit"
            disabled={!friendHandleInput.trim() || friendBusy}
            className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>Convidar</span>
          </button>
        </form>

        {friendStatusMsg && <p className="text-xs text-zinc-300">{friendStatusMsg}</p>}

        {/* Pending Incoming */}
        {pendingIncoming.length > 0 && (
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-medium text-zinc-400">
              Convites recebidos
            </h3>
            <div className="divide-y divide-white/[0.05]">
              {pendingIncoming.map((f) => (
                <div
                  key={f.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {f.requesterName || 'Usuário'}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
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
                      className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors"
                    >
                      Aceitar
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFriendship(f.id)}
                      aria-label="Recusar convite"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-[#1A1D26] text-zinc-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending Outgoing */}
        {pendingOutgoing.length > 0 && (
          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-medium text-zinc-400">
              Convites enviados
            </h3>
            <div className="divide-y divide-white/[0.05]">
              {pendingOutgoing.map((f) => (
                <div
                  key={f.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-200 truncate">
                      {f.recipientName || 'Usuário'}
                    </div>
                    <div className="text-xs text-zinc-500 truncate">
                      @{f.recipientHandle || f.recipientId.slice(0, 8)} · Aguardando
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFriendship(f.id)}
                    className="min-h-[36px] px-3 rounded-lg text-xs text-zinc-400 hover:text-rose-400"
                  >
                    Cancelar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Accepted Friends */}
        <div className="space-y-2 pt-1">
          <h3 className="text-xs font-medium text-zinc-400">
            Conectados ({acceptedFriendProfiles.length})
          </h3>
          {acceptedFriendProfiles.length === 0 ? (
            <p className="text-xs text-zinc-500 py-1">
              Nenhum amigo conectado ainda. Você também pode convidar por código na aba Match.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {acceptedFriendProfiles.map((fp) => {
                const friendship = friendships.find(
                  (f) => f.status === 'accepted' && f.participantIds.includes(fp.uid)
                );
                return (
                  <div
                    key={fp.uid}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUser?.(fp.uid)}
                      disabled={!onOpenUser}
                      className="flex items-center gap-3 min-w-0 text-left disabled:cursor-default group"
                    >
                      {fp.photoURL ? (
                        <img
                          src={fp.photoURL}
                          alt={fp.displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover shrink-0 bg-[#1A1D26]"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#1A1D26] flex items-center justify-center text-xs font-semibold text-zinc-200 shrink-0">
                          {fp.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white group-hover:text-rose-400 flex items-center gap-1.5 truncate transition-colors">
                          <span className="truncate">{fp.displayName}</span>
                          <UserCheck className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        </div>
                        <div className="text-xs text-zinc-400 truncate tabular-nums">
                          @{fp.handle} · {fp.streamingIds.length} streamings
                        </div>
                      </div>
                    </button>
                    {friendship && (
                      <button
                        type="button"
                        onClick={() => removeFriendship(friendship.id)}
                        aria-label="Remover amigo"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Section 5: Privacy, Data Export & Account */}
      <div className="pb-6 border-b border-white/[0.07] space-y-5">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-rose-400" />
          <h2 className="text-base font-semibold text-white">Privacidade e conta</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-400">Visibilidade do perfil</div>
            <div className="inline-flex p-1 rounded-xl bg-[#151821]">
              {(
                [
                  { id: 'public', label: 'Público' },
                  { id: 'friends', label: 'Só amigos' },
                ] as const
              ).map((opt) => {
                const active = (profile.privacyLevel || 'public') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={privacyBusy}
                    onClick={() =>
                      handlePrivacyChange(opt.id, profile.allowInvitesFrom || 'everyone')
                    }
                    className={`min-h-[36px] px-4 rounded-lg text-xs font-medium transition-colors ${
                      active ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-400">Quem pode enviar convite</div>
            <div className="inline-flex p-1 rounded-xl bg-[#151821]">
              {(
                [
                  { id: 'everyone', label: 'Todos' },
                  { id: 'friends', label: 'Restrito' },
                ] as const
              ).map((opt) => {
                const active = (profile.allowInvitesFrom || 'everyone') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={privacyBusy}
                    onClick={() =>
                      handlePrivacyChange(profile.privacyLevel || 'public', opt.id)
                    }
                    className={`min-h-[36px] px-4 rounded-lg text-xs font-medium transition-colors ${
                      active ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {(profile.blockedUids || []).length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5" />
              <span>Usuários bloqueados ({(profile.blockedUids || []).length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(profile.blockedUids || []).map((blockedUid) => (
                <button
                  key={blockedUid}
                  type="button"
                  onClick={() =>
                    toggleBlockedUser(profile.uid, profile.blockedUids || [], blockedUid)
                  }
                  className="min-h-[34px] px-3 rounded-lg bg-[#151821] hover:bg-[#1E222E] text-xs text-zinc-300 inline-flex items-center gap-1.5"
                >
                  <span>Desbloquear ({blockedUid.slice(0, 6)}...)</span>
                  <X className="w-3 h-3 text-rose-400" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-rose-400" />
            <span>Exportar JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-rose-400" />
            <span>Exportar CSV</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors sm:ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir conta e dados</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 sm:ml-auto">
              <span className="text-xs text-rose-300">Confirmar exclusão?</span>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleDeleteAccount}
                className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {deleteBusy ? 'Excluindo...' : 'Sim, excluir'}
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setConfirmDelete(false)}
                className="min-h-[36px] px-3 rounded-lg bg-[#1A1D26] text-xs text-zinc-300"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>

        {privacyMsg && <p className="text-xs text-zinc-300">{privacyMsg}</p>}
      </div>

      {/* Section 6: Install & Logout */}
      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        <div className="flex-1">
          <PWAInstallButton variant="full" />
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[44px] px-5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sair da conta</span>
        </button>
      </div>

      {/* Favorite Picker Modal */}
      {pickerSlotIndex !== null && (
        <FavoritePickerModal
          existingKeys={favorites.map((f) => f.itemKey)}
          localItems={mediaItems}
          onSelect={handleSelectFavorite}
          onClose={() => setPickerSlotIndex(null)}
        />
      )}

      {/* TV Time CSV Importer */}
      {showTvTimeImport && (
        <TvTimeImportModal
          uid={profile.uid}
          existingMap={mediaMap}
          onClose={() => setShowTvTimeImport(false)}
        />
      )}
    </section>
  );
};
