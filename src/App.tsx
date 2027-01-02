import React, { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Compass,
  Flame,
  Loader2,
  User,
  Users,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { FriendProfileModal } from './components/FriendProfileModal';
import { GroupMatchView } from './components/GroupMatchView';
import { ListsAndWatchedView } from './components/ListsAndWatchedView';
import { MediaDetailModal } from './components/MediaDetailModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingModal } from './components/OnboardingModal';
import { PersonDetailModal } from './components/PersonDetailModal';
import { ProfileAndStreamingsView } from './components/ProfileAndStreamingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecommendationsFeedView } from './components/RecommendationsFeedView';
import { SharedListModal } from './components/SharedListModal';
import { StarRatingPicker } from './components/StarRatingPicker';
import { SuggestionsView } from './components/SuggestionsView';
import { WrappedModal } from './components/WrappedModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { checkApiHealth, fetchMediaDetails, fetchTmdbConfig } from './lib/tmdbClient';
import {
  createWatchlist,
  DEFAULT_LIST_ID,
  deleteWatchlist,
  renameWatchlist,
  toggleDismissedSuggestion,
  toggleMediaInList,
  toggleWatchedMedia,
} from './lib/userActions';
import type {
  GenreOption,
  MediaItem,
  MediaType,
  NotificationItem,
  UserList,
  WatchProvider,
} from './types';

type TabKey = 'explore' | 'feed' | 'library' | 'match' | 'profile';
type ExploreSubTab = 'discover' | 'suggestions';
type LibrarySubTab = 'lists' | 'watched';
type EmailAuthMode = 'register' | 'login';

function getAuthErrorCode(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return null;
}

function getAuthErrorMessage(error: unknown): string {
  const code = getAuthErrorCode(error);
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Este domínio não está autorizado no Firebase. No Console do Firebase, abra Authentication > Settings > Authorized domains e adicione ${window.location.hostname}.`;
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.';
    case 'auth/operation-not-allowed':
      return 'O login por e-mail/senha está desativado no Firebase. Ative E-mail/senha em Authentication > Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'A janela de login foi fechada antes de concluir. Tente novamente.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui uma conta. Use “Primeiro acesso ou esqueceu a senha?” para criar ou redefinir a senha.';
    case 'auth/invalid-email':
      return 'Digite um endereço de e-mail válido.';
    case 'auth/weak-password':
      return 'A senha é muito curta. Use pelo menos 6 caracteres.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'E-mail ou senha incorretos.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas. Aguarde um pouco antes de tentar novamente.';
    default:
      return code
        ? `Não foi possível autenticar (${code}). Verifique a configuração do Firebase e tente novamente.`
        : 'Não foi possível autenticar. Verifique sua conexão e tente novamente.';
  }
}

const MainShell: React.FC = () => {
  const {
    firebaseUser,
    profile,
    authReady,
    lists,
    mediaItems,
    mediaMap,
    wantToWatchItems,
    watchedItems,
    friendships,
    acceptedFriendProfiles,
    acceptedFriendUids,
    sharedViewerUids,
    notifications,
    unreadNotificationsCount,
    syncError,
    resyncSharedWatchlist,
    signInWithEmail,
    createAccountWithEmail,
    sendPasswordReset,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<TabKey>('explore');
  const [exploreSubTab, setExploreSubTab] = useState<ExploreSubTab>('discover');
  const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('lists');
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(null);
  const [sharedListId, setSharedListId] = useState<string | null>(null);

  const [tmdbConfigured, setTmdbConfigured] = useState(true);
  const [tmdbConfigError, setTmdbConfigError] = useState<string | null>(null);
  const [genres, setGenres] = useState<GenreOption[]>([]);
  const [providers, setProviders] = useState<WatchProvider[]>([]);
  const [detailItem, setDetailItem] = useState<MediaItem | null>(null);
  const [detailOptions, setDetailOptions] = useState<{
    initialTab?: 'overview' | 'credits' | 'seasons' | 'forum';
    initialSeasonNumber?: number;
  } | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<{
    id: number;
    name: string;
    profilePath?: string;
  } | null>(null);
  const [viewingUserUid, setViewingUserUid] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showWrapped, setShowWrapped] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [ratingPromptItem, setRatingPromptItem] = useState<MediaItem | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [emailAuthMode, setEmailAuthMode] = useState<EmailAuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [resetEmailSent, setResetEmailSent] = useState(false);

  const handleOpenDetail = (
    item: MediaItem,
    options?: {
      initialTab?: 'overview' | 'credits' | 'seasons' | 'forum';
      initialSeasonNumber?: number;
    }
  ) => {
    setDetailOptions(options ?? null);
    setDetailItem(item);
  };

  const handleOpenPerson = (id: number, name: string, profilePath?: string) => {
    setSelectedPerson({ id, name, profilePath });
  };

  // Read ?session=CODE and ?list=SHARE_ID deep links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('session');
    if (code) {
      setInitialJoinCode(code.toUpperCase());
      setActiveTab('match');
    }
    const listParam = params.get('list');
    if (listParam) {
      setSharedListId(listParam);
    }
  }, []);

  const handleCloseSharedList = () => {
    setSharedListId(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('list')) {
      url.searchParams.delete('list');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const shouldShowOnboarding = (() => {
    if (!profile || onboardingDismissed) return false;
    if (profile.onboardingCompleted === true) return false;
    if (watchedItems.length > 0 || lists.length === 0) return false;
    try {
      if (localStorage.getItem(`cinematch_onboarding_done_${profile.uid}`) === '1') {
        return false;
      }
    } catch {
      // ignore
    }
    return true;
  })();

  const handleCloseOnboarding = () => {
    setOnboardingDismissed(true);
    if (profile) {
      try {
        localStorage.setItem(`cinematch_onboarding_done_${profile.uid}`, '1');
      } catch {
        // ignore
      }
    }
  };

  const handleDismissSuggestion = async (itemKey: string) => {
    if (!profile) return;
    try {
      await toggleDismissedSuggestion(profile.uid, profile.dismissedKeys || [], itemKey);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao dispensar sugestão.');
    }
  };

  const handleNotificationNavigate = async (notif: NotificationItem) => {
    if (notif.targetType === 'match') {
      if (notif.targetId) setInitialJoinCode(notif.targetId.toUpperCase());
      setActiveTab('match');
      return;
    }
    if (notif.targetType === 'feed' || notif.targetType === 'friends') {
      setActiveTab('feed');
      return;
    }
    if (notif.targetType === 'profile') {
      setActiveTab('profile');
      return;
    }
    if (notif.targetType === 'media' && notif.targetId) {
      const existing = mediaMap.get(notif.targetId);
      if (existing) {
        handleOpenDetail(existing);
        return;
      }
      const match = notif.targetId.match(/^(movie|tv)[_:](\d+)$/);
      if (match) {
        const mediaType = match[1] as MediaType;
        const tmdbId = Number(match[2]);
        try {
          const full = await fetchMediaDetails(mediaType, tmdbId);
          handleOpenDetail(full);
        } catch {
          setActionError('Não foi possível abrir os detalhes deste título agora.');
        }
      }
    }
  };

  // Load TMDB genres & BR providers config
  useEffect(() => {
    let cancelled = false;
    checkApiHealth()
      .then(async (health) => {
        if (cancelled) return;
        setTmdbConfigured(health.tmdbConfigured);
        if (health.tmdbConfigured) {
          try {
            const cfg = await fetchTmdbConfig();
            if (!cancelled) {
              setGenres(cfg.genres);
              setProviders(cfg.providers);
            }
          } catch (err) {
            if (!cancelled) {
              setTmdbConfigError(
                err instanceof Error ? err.message : 'Erro ao carregar configuração do TMDB.'
              );
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setTmdbConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleEmailAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSignInError(null);
    setResetEmailSent(false);
    if (emailAuthMode === 'register' && password !== passwordConfirmation) {
      setSignInError('As senhas não conferem.');
      return;
    }

    setAuthLoading(true);
    try {
      if (emailAuthMode === 'register') {
        await createAccountWithEmail(email.trim(), password);
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (error) {
      setSignInError(getAuthErrorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setSignInError(null);
    setResetEmailSent(false);
    if (!email.trim()) {
      setSignInError('Digite seu e-mail acima para receber as instruções de criação ou redefinição de senha.');
      return;
    }

    setAuthLoading(true);
    try {
      await sendPasswordReset(email.trim());
      setResetEmailSent(true);
    } catch (error) {
      const code = getAuthErrorCode(error);
      if (code === 'auth/operation-not-allowed') {
        setSignInError('A redefinição por e-mail está desativada no Firebase Authentication.');
      } else {
        setSignInError(getAuthErrorMessage(error));
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleToggleWantToWatch = async (item: MediaItem) => {
    if (!profile) return;
    setActionError(null);
    try {
      await toggleMediaInList(
        profile.uid,
        profile.displayName,
        item,
        mediaMap.get(item.itemKey),
        DEFAULT_LIST_ID,
        sharedViewerUids
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar sua lista.');
    }
  };

  const handleToggleWatched = async (item: MediaItem) => {
    if (!profile) return;
    setActionError(null);
    try {
      const current = mediaMap.get(item.itemKey);
      const nextWatched = !current?.watched;
      await toggleWatchedMedia(profile.uid, item, current, nextWatched);
      if (nextWatched) {
        setRatingPromptItem(item);
      } else if (ratingPromptItem?.itemKey === item.itemKey) {
        setRatingPromptItem(null);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar assistidos.');
    }
  };

  const handleToggleListFromModal = async (item: MediaItem, listId: string) => {
    if (!profile) return;
    setActionError(null);
    try {
      await toggleMediaInList(
        profile.uid,
        profile.displayName,
        item,
        mediaMap.get(item.itemKey),
        listId,
        sharedViewerUids
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar lista.');
    }
  };

  const handleToggleWatchedFromModal = async (
    item: MediaItem,
    watched: boolean,
    rating?: number
  ) => {
    if (!profile) return;
    setActionError(null);
    try {
      await toggleWatchedMedia(
        profile.uid,
        item,
        mediaMap.get(item.itemKey),
        watched,
        rating
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar nota.');
    }
  };

  const handleCreateListAndAdd = async (item: MediaItem, name: string) => {
    if (!profile) return;
    setActionError(null);
    try {
      const newId = await createWatchlist(profile.uid, name);
      await toggleMediaInList(
        profile.uid,
        profile.displayName,
        item,
        mediaMap.get(item.itemKey),
        newId,
        sharedViewerUids
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao criar lista.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0C10] flex items-center justify-center">
        <Loader2 className="w-7 h-7 text-rose-500 animate-spin" />
      </div>
    );
  }

  // Unauthenticated View
  if (!firebaseUser || !profile) {
    return (
      <div className="min-h-screen bg-[#0B0C10] text-zinc-100 flex flex-col">
        <header className="w-full max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8 border-b border-zinc-900">
          <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            CineMatch
          </span>
          <span className="text-xs text-zinc-400">Acesso por e-mail</span>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 md:py-20 flex flex-col justify-center gap-12">
          <div className="max-w-2xl space-y-6">
            <h1 className="font-display text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.1] text-balance">
              Decida o que assistir sem perder meia hora rolando catálogos.
            </h1>
            <p className="text-base text-zinc-400 leading-relaxed max-w-xl">
              Marque filmes e séries assistidos, crie listas personalizadas, selecione os
              streamings que você assina e dê match em grupo estilo Tinder com as listas de quem
              vai assistir com você.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <PWAInstallButton variant="compact" />
            </div>

            <form
              onSubmit={handleEmailAuth}
              className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#111319] p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-semibold text-white">
                  {emailAuthMode === 'register' ? 'Crie sua conta com e-mail' : 'Entre com seu e-mail'}
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Use qualquer endereço de e-mail. No primeiro acesso, solicite um link para criar sua senha.
                </p>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">E-mail</span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={authLoading}
                  className="w-full rounded-xl border border-zinc-700 bg-[#0B0C10] px-3 py-2.5 text-sm text-white outline-none focus:border-rose-500 disabled:opacity-60"
                  placeholder="voce@exemplo.com"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-300">Senha</span>
                <input
                  type="password"
                  autoComplete={emailAuthMode === 'register' ? 'new-password' : 'current-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={authLoading}
                  className="w-full rounded-xl border border-zinc-700 bg-[#0B0C10] px-3 py-2.5 text-sm text-white outline-none focus:border-rose-500 disabled:opacity-60"
                  placeholder="Mínimo de 6 caracteres"
                />
              </label>
              {emailAuthMode === 'register' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-300">Confirme a senha</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={passwordConfirmation}
                    onChange={(event) => setPasswordConfirmation(event.target.value)}
                    disabled={authLoading}
                    className="w-full rounded-xl border border-zinc-700 bg-[#0B0C10] px-3 py-2.5 text-sm text-white outline-none focus:border-rose-500 disabled:opacity-60"
                    placeholder="Digite a senha novamente"
                  />
                </label>
              )}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-60"
              >
                {authLoading
                  ? 'Aguarde...'
                  : emailAuthMode === 'register'
                    ? 'Criar conta'
                    : 'Entrar com e-mail'}
              </button>
              {emailAuthMode === 'login' && (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handlePasswordReset}
                  className="w-full text-center text-xs font-semibold text-rose-400 hover:text-rose-300 disabled:opacity-60"
                >
                  {authLoading ? 'Enviando...' : 'Primeiro acesso ou esqueceu a senha?'}
                </button>
              )}
              {resetEmailSent && (
                <p role="status" className="text-xs leading-relaxed text-emerald-300">
                  Se houver uma conta com esse e-mail, enviaremos instruções para criar ou redefinir a senha. Confira sua caixa de entrada e o spam.
                  Se a conta foi criada somente com Google e não receber o e-mail, será necessário reativar o Google temporariamente para vinculá-la.
                </p>
              )}
              {signInError && (
                <p role="alert" className="text-xs leading-relaxed text-rose-300">
                  {signInError}
                </p>
              )}
              <p className="text-center text-xs text-zinc-400">
                {emailAuthMode === 'register' ? 'Já tem uma conta?' : 'Ainda não tem uma conta?'}{' '}
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    setEmailAuthMode((mode) => (mode === 'register' ? 'login' : 'register'));
                    setSignInError(null);
                  }}
                  className="font-semibold text-rose-400 hover:text-rose-300 disabled:opacity-60"
                >
                  {emailAuthMode === 'register' ? 'Entrar' : 'Criar conta'}
                </button>
              </p>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-zinc-900">
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">Filtros completos de cinema e TV</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Filtre por nota, gênero, data de lançamento, duração e pelos streamings disponíveis
                no Brasil.
              </p>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">Listas e histórico sincronizados</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Salve tudo o que já assistiu com sua nota pessoal e monte quantas listas quiser para
                ver depois.
              </p>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-white">Match em grupo em tempo real</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Deslize esquerda ou direita nas listas combinadas do grupo até dar match por
                unanimidade ou maioria.
              </p>
            </div>
          </div>
        </main>
        {sharedListId && (
          <SharedListModal
            shareId={sharedListId}
            onClose={handleCloseSharedList}
          />
        )}
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0C10] text-zinc-100 flex flex-col">
      {/* Desktop Top Bar (Strict 3-zone contract) */}
      <header className="hidden lg:flex sticky top-0 z-30 bg-[#0B0C10]/90 backdrop-blur-md border-b border-zinc-900">
        <div className="max-w-7xl w-full mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            CineMatch
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'explore', label: 'Explorar' },
                { id: 'feed', label: 'Feed' },
                { id: 'library', label: 'Biblioteca' },
                { id: 'match', label: 'Match' },
                { id: 'profile', label: 'Perfil' },
              ] as const
            ).map((navItem) => (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setActiveTab(navItem.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === navItem.id
                    ? 'text-white border-rose-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-100'
                }`}
              >
                {navItem.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNotifications(true)}
              aria-label="Notificações"
              className="relative min-h-[40px] min-w-[40px] rounded-xl bg-[#151821] hover:bg-[#1E222E] text-zinc-200 flex items-center justify-center transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('match')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              Novo Match
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 bg-[#0B0C10]/90 backdrop-blur-md border-b border-zinc-900 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('explore')}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          CineMatch
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            aria-label="Notificações"
            className="relative min-h-[38px] min-w-[38px] rounded-xl bg-[#151821] text-zinc-200 flex items-center justify-center"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-[9px] font-bold text-white flex items-center justify-center tabular-nums">
                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
              </span>
            )}
          </button>
          <PWAInstallButton variant="compact" />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-6 pt-5 pb-24 lg:pb-12">
        {actionError && (
          <div className="mb-4 rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-rose-300 hover:text-white font-medium shrink-0"
            >
              Fechar
            </button>
          </div>
        )}
        {activeTab === 'explore' && (
          <div className="space-y-5">
            <div className="flex items-center gap-6 border-b border-white/[0.08]">
              {(
                [
                  { id: 'discover', label: 'Catálogo' },
                  { id: 'suggestions', label: 'Sugeridos' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setExploreSubTab(sub.id)}
                  className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap focus:outline-none focus-visible:text-white ${
                    exploreSubTab === sub.id
                      ? 'text-white border-rose-500'
                      : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {exploreSubTab === 'discover' ? (
              <ExploreView
                embedded
                uid={profile.uid}
                mediaItems={mediaItems}
                lists={lists}
                genres={genres}
                providers={providers}
                userStreamingIds={profile.streamingIds}
                mediaMap={mediaMap}
                tmdbConfigured={tmdbConfigured}
                tmdbConfigError={tmdbConfigError}
                onOpenDetail={handleOpenDetail}
                onToggleWantToWatch={handleToggleWantToWatch}
                onToggleList={handleToggleListFromModal}
                onToggleWatched={handleToggleWatched}
                onOpenStreamingSettings={() => setActiveTab('profile')}
              />
            ) : (
              <SuggestionsView
                embedded
                mediaItems={mediaItems}
                lists={lists}
                mediaMap={mediaMap}
                userStreamingIds={profile.streamingIds}
                dismissedKeys={profile.dismissedKeys || []}
                onDismiss={handleDismissSuggestion}
                onOpenDetail={handleOpenDetail}
                onOpenPerson={handleOpenPerson}
                onToggleWantToWatch={handleToggleWantToWatch}
                onToggleList={handleToggleListFromModal}
                onToggleWatched={handleToggleWatched}
                onGoToExplore={() => setExploreSubTab('discover')}
              />
            )}
          </div>
        )}

        {activeTab === 'feed' && (
          <RecommendationsFeedView
            profile={profile}
            friendships={friendships}
            acceptedFriendProfiles={acceptedFriendProfiles}
            acceptedFriendUids={acceptedFriendUids}
            wantToWatchItems={wantToWatchItems}
            mediaMap={mediaMap}
            onOpenDetail={handleOpenDetail}
            onToggleWantToWatch={handleToggleWantToWatch}
            onOpenUser={setViewingUserUid}
          />
        )}

        {activeTab === 'library' && (
          <div className="space-y-5">
            <div className="flex items-center gap-6 border-b border-white/[0.08]">
              {(
                [
                  { id: 'lists', label: 'Listas' },
                  { id: 'watched', label: 'Assistidos' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setLibrarySubTab(sub.id)}
                  className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap focus:outline-none focus-visible:text-white ${
                    librarySubTab === sub.id
                      ? 'text-white border-rose-500'
                      : 'text-zinc-400 border-transparent hover:text-zinc-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <ListsAndWatchedView
              mode={librarySubTab}
              embedded
              profile={profile}
              uid={profile.uid}
              lists={lists}
              mediaItems={mediaItems}
              mediaMap={mediaMap}
              genres={genres}
              providers={providers}
              userStreamingIds={profile.streamingIds}
              onOpenDetail={handleOpenDetail}
              onToggleWantToWatch={handleToggleWantToWatch}
              onToggleList={handleToggleListFromModal}
              onToggleWatched={handleToggleWatched}
              onCreateList={(name) => createWatchlist(profile.uid, name).then(() => undefined)}
              onRenameList={(listId, name) => renameWatchlist(profile.uid, listId, name)}
              onDeleteList={(list: UserList) => deleteWatchlist(profile.uid, list, mediaItems)}
              onOpenStreamingSettings={() => setActiveTab('profile')}
              onOpenWrapped={() => setShowWrapped(true)}
              onGoToExplore={() => {
                setActiveTab('explore');
                setExploreSubTab('discover');
              }}
            />
          </div>
        )}

        {activeTab === 'match' && (
          <GroupMatchView
            profile={profile}
            lists={lists}
            wantToWatchItems={wantToWatchItems}
            acceptedFriendProfiles={acceptedFriendProfiles}
            genres={genres}
            providers={providers}
            initialJoinCode={initialJoinCode}
            syncError={syncError}
            onResyncSharedWatchlist={resyncSharedWatchlist}
            onOpenDetail={handleOpenDetail}
            onGoToProfile={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileAndStreamingsView
            profile={profile}
            providers={providers}
            lists={lists}
            mediaItems={mediaItems}
            friendships={friendships}
            acceptedFriendProfiles={acceptedFriendProfiles}
            acceptedFriendUids={acceptedFriendUids}
            wantToWatchItems={wantToWatchItems}
            onOpenDetail={handleOpenDetail}
            onOpenWrapped={() => setShowWrapped(true)}
            onOpenUser={setViewingUserUid}
            onLogout={logout}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (64px height, total mobile sticky chrome ~13.7% <= 15% cap) */}
      <nav
        aria-label="Navegação principal"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#0B0C10]/95 backdrop-blur-md border-t border-zinc-900 grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'explore', label: 'Explorar', icon: Compass },
            { id: 'feed', label: 'Feed', icon: Users },
            { id: 'library', label: 'Biblioteca', icon: Bookmark },
            { id: 'match', label: 'Match', icon: Flame },
            { id: 'profile', label: 'Perfil', icon: User },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-rose-400' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Media Detail Modal */}
      {detailItem && (
        <MediaDetailModal
          profile={profile}
          item={detailItem}
          userItem={mediaMap.get(detailItem.itemKey)}
          lists={lists}
          userStreamingIds={profile.streamingIds}
          allProviders={providers}
          acceptedFriendProfiles={acceptedFriendProfiles}
          acceptedFriendUids={acceptedFriendUids}
          initialTab={detailOptions?.initialTab}
          initialSeasonNumber={detailOptions?.initialSeasonNumber}
          onClose={() => {
            setDetailItem(null);
            setDetailOptions(null);
          }}
          onToggleList={handleToggleListFromModal}
          onToggleWatched={handleToggleWatchedFromModal}
          onCreateListAndAdd={handleCreateListAndAdd}
          onOpenPerson={handleOpenPerson}
          onOpenUser={setViewingUserUid}
        />
      )}

      {/* Actor / Crew Filmography Modal */}
      {selectedPerson && (
        <PersonDetailModal
          personId={selectedPerson.id}
          initialName={selectedPerson.name}
          initialProfilePath={selectedPerson.profilePath}
          onClose={() => setSelectedPerson(null)}
          onOpenMedia={(media) => {
            setSelectedPerson(null);
            handleOpenDetail(media);
          }}
        />
      )}

      {/* Quick 5-Star Rating Prompt after marking as Watched */}
      {ratingPromptItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setRatingPromptItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#13151C] border border-zinc-700 p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <div className="text-xs font-medium text-emerald-400">
                Marcado como assistido!
              </div>
              <h3 className="text-base font-bold text-white leading-snug line-clamp-2">
                Quantas estrelas você dá para {ratingPromptItem.title}?
              </h3>
            </div>

            <div className="flex justify-center py-1">
              <StarRatingPicker
                size="lg"
                showLabel={false}
                value={mediaMap.get(ratingPromptItem.itemKey)?.userRating || 0}
                onChange={async (score) => {
                  await handleToggleWatchedFromModal(ratingPromptItem, true, score);
                  setRatingPromptItem(null);
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target = ratingPromptItem;
                  setRatingPromptItem(null);
                  handleOpenDetail(target, { initialTab: 'forum' });
                }}
                className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-rose-400 hover:bg-zinc-900"
              >
                Abrir fórum
              </button>
              <button
                type="button"
                onClick={() => setRatingPromptItem(null)}
                className="min-h-[40px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
              >
                Avaliar depois
              </button>
            </div>
          </div>
        </div>
      )}

      {showNotifications && (
        <NotificationsDrawer
          notifications={notifications}
          onClose={() => setShowNotifications(false)}
          onNavigate={handleNotificationNavigate}
        />
      )}

      {viewingUserUid && (
        <FriendProfileModal
          targetUid={viewingUserUid}
          currentUser={profile}
          myMediaItems={mediaItems}
          friendships={friendships}
          onClose={() => setViewingUserUid(null)}
          onOpenDetail={(media) => {
            setViewingUserUid(null);
            handleOpenDetail(media);
          }}
        />
      )}

      {sharedListId && (
        <SharedListModal
          shareId={sharedListId}
          onClose={handleCloseSharedList}
          onOpenDetail={(media) => {
            handleCloseSharedList();
            handleOpenDetail(media);
          }}
        />
      )}

      {showWrapped && (
        <WrappedModal
          profile={profile}
          mediaItems={mediaItems}
          onClose={() => setShowWrapped(false)}
        />
      )}

      {shouldShowOnboarding && (
        <OnboardingModal
          profile={profile}
          providers={providers}
          mediaMap={mediaMap}
          onClose={handleCloseOnboarding}
        />
      )}

      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
