import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Pencil,
  Reply,
  Search,
  Send,
  Smile,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildForumScopeKey,
  createForumPost,
  deleteForumPost,
  isValidForumMediaUrl,
  processImageFileForForum,
  toggleForumReaction,
  updateForumPost,
} from '../lib/forumActions';
import { toggleBlockedUser } from '../lib/moderation';
import { ReportModal } from './ReportModal';
import { formatStarScore } from './StarRatingPicker';
import type { ForumPost, ForumReaction, ForumScopeType, UserProfile } from '../types';

interface ForumSectionProps {
  profile: UserProfile;
  itemKey: string;
  scopeType: ForumScopeType;
  scopeLabel: string;
  mediaTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  userRating?: number;
  onOpenUser?: (uid: string) => void;
}

interface GifResult {
  id: string;
  title: string;
  previewUrl: string;
  url: string;
}

const CINEMA_EMOJIS = [
  '🔥', '😍', '👏', '😭', '😂', '😱', '🤯', '🤩',
  '💔', '😡', '🤔', '😴', '🙄', '🥹', '😤', '👀',
  '🍿', '🎬', '🎥', '⭐', '💯', '❤️', '👍', '👎',
  '👑', '🎭', '💀', '✨', '🎯', '🙌', '🫶', '🤝',
];

function formatRelativeDate(ts?: { seconds: number; nanoseconds: number } | null): string {
  if (!ts?.seconds) return 'Agora';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000 - ts.seconds));
  if (diffSec < 60) return 'Agora';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  const d = new Date(ts.seconds * 1000);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

interface ComposerProps {
  placeholder: string;
  submitLabel: string;
  userRating?: number;
  replyToLabel?: string;
  autoFocus?: boolean;
  onCancel?: () => void;
  onSubmit: (data: {
    content: string;
    spoiler: boolean;
    rating?: number;
    mediaType?: 'image' | 'gif';
    mediaUrl?: string;
  }) => Promise<void>;
}

const ForumComposer: React.FC<ComposerProps> = ({
  placeholder,
  submitLabel,
  userRating,
  replyToLabel,
  autoFocus = false,
  onCancel,
  onSubmit,
}) => {
  const [content, setContent] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [includeRating, setIncludeRating] = useState(Boolean(userRating && userRating > 0 && !replyToLabel));
  const [mediaType, setMediaType] = useState<'image' | 'gif' | undefined>();
  const [mediaUrl, setMediaUrl] = useState('');
  const [activePanel, setActivePanel] = useState<'none' | 'emoji' | 'gif'>('none');
  const [localError, setLocalError] = useState<string | null>(null);
  const [processingFile, setProcessingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // GIF panel state
  const [gifUrlInput, setGifUrlInput] = useState('');
  const [gifQuery, setGifQuery] = useState('');
  const [gifConfigured, setGifConfigured] = useState<boolean | null>(null);
  const [gifResults, setGifResults] = useState<GifResult[]>([]);
  const [gifError, setGifError] = useState<string | null>(null);
  const [loadingGifs, setLoadingGifs] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const searchGifs = async (q: string) => {
    setLoadingGifs(true);
    setGifError(null);
    try {
      const resp = await fetch(`/api/gifs/search?q=${encodeURIComponent(q)}`);
      if (!resp.ok) {
        setGifConfigured(false);
        setGifResults([]);
        setGifError('Busca de GIF indisponível agora. Cole um link abaixo ou envie do dispositivo.');
        return;
      }
      const data = (await resp.json()) as { configured: boolean; results: GifResult[] };
      setGifConfigured(Boolean(data.configured));
      setGifResults(data.results || []);
      if (!data.configured) {
        setGifError('Cole um link direto de GIF (Giphy/Tenor) ou envie um arquivo abaixo.');
      }
    } catch {
      setGifConfigured(false);
      setGifError('Não foi possível conectar à busca de GIFs. Tente colar um link.');
    } finally {
      setLoadingGifs(false);
    }
  };

  useEffect(() => {
    if (activePanel === 'gif' && gifConfigured === null) {
      searchGifs('');
    }
  }, [activePanel, gifConfigured]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingFile(true);
    setLocalError(null);
    try {
      const processed = await processImageFileForForum(file);
      setMediaUrl(processed.mediaUrl);
      setMediaType(processed.mediaType);
      setActivePanel('none');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao anexar imagem.');
    } finally {
      setProcessingFile(false);
    }
  };

  const handleAttachGifUrl = () => {
    const clean = gifUrlInput.trim();
    if (!isValidForumMediaUrl(clean)) {
      setLocalError('Cole um link válido de GIF começando com https://');
      return;
    }
    setLocalError(null);
    setMediaUrl(clean);
    setMediaType('gif');
    setGifUrlInput('');
    setActivePanel('none');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!content.trim() && !mediaUrl) || submitting) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      await onSubmit({
        content,
        spoiler: isSpoiler,
        rating:
          includeRating && userRating && userRating > 0 && !replyToLabel
            ? userRating
            : undefined,
        mediaType: mediaUrl ? mediaType : undefined,
        mediaUrl: mediaUrl || undefined,
      });
      setContent('');
      setIsSpoiler(false);
      setMediaUrl('');
      setMediaType(undefined);
      setActivePanel('none');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao publicar.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSend}
      className="rounded-2xl bg-[#1B1E28] border border-zinc-800 p-3 space-y-2.5"
    >
      {replyToLabel && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 truncate">
            <Reply className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Respondendo a <strong>{replyToLabel}</strong></span>
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancelar resposta"
              className="text-zinc-400 hover:text-white p-0.5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <textarea
        value={content}
        autoFocus={autoFocus}
        onChange={(e) => setContent(e.target.value)}
        maxLength={1500}
        rows={replyToLabel ? 2 : 3}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 resize-none focus:outline-none leading-relaxed"
      />

      {/* Media Preview */}
      {mediaUrl && (
        <div className="relative inline-block max-w-full rounded-xl overflow-hidden border border-zinc-700 bg-zinc-950">
          <img
            src={mediaUrl}
            alt={mediaType === 'gif' ? 'GIF anexado' : 'Foto anexada'}
            referrerPolicy="no-referrer"
            className="max-h-52 w-auto object-contain"
          />
          <button
            type="button"
            onClick={() => {
              setMediaUrl('');
              setMediaType(undefined);
            }}
            aria-label="Remover mídia"
            className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Emoji Picker Drawer */}
      {activePanel === 'emoji' && (
        <div className="rounded-xl bg-[#13151C] border border-zinc-800 p-2 grid grid-cols-8 gap-1">
          {CINEMA_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setContent((prev) => `${prev}${emoji}`)}
              className="min-h-[40px] rounded-lg hover:bg-zinc-800 active:scale-95 text-xl flex items-center justify-center transition-transform"
              aria-label={`Inserir ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* GIF Picker Drawer */}
      {activePanel === 'gif' && (
        <div className="rounded-xl bg-[#13151C] border border-zinc-800 p-3 space-y-2.5">
          {gifConfigured && (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      searchGifs(gifQuery);
                    }
                  }}
                  placeholder="Buscar GIF (ex: aplausos, choque...)"
                  className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={() => searchGifs(gifQuery)}
                  className="min-h-[40px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white"
                  aria-label="Buscar GIFs"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
              {loadingGifs ? (
                <div className="py-4 flex justify-center text-zinc-500">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                  {gifResults.map((gif) => (
                    <button
                      key={gif.id}
                      type="button"
                      onClick={() => {
                        setMediaUrl(gif.url);
                        setMediaType('gif');
                        setActivePanel('none');
                      }}
                      className="aspect-video rounded-lg overflow-hidden bg-zinc-900 border border-zinc-800 hover:border-rose-500 transition-colors"
                    >
                      <img
                        src={gif.previewUrl}
                        alt={gif.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {gifError && (
            <p className="text-[11px] text-amber-300/90 leading-snug">{gifError}</p>
          )}

          {/* Always-available paste GIF URL + device GIF upload */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                type="url"
                value={gifUrlInput}
                onChange={(e) => setGifUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAttachGifUrl();
                  }
                }}
                placeholder="Cole o link do GIF (https://...)"
                className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={handleAttachGifUrl}
                disabled={!gifUrlInput.trim()}
                className="min-h-[40px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-medium text-white whitespace-nowrap"
              >
                Usar
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[36px] px-3 rounded-lg bg-[#1B1E28] hover:bg-zinc-800 border border-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-rose-400" />
                <span>Enviar .GIF do dispositivo</span>
              </button>
              <a
                href="https://giphy.com/search/movie-reaction"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 rounded-lg bg-[#1B1E28] hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1"
              >
                <span>Giphy</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://tenor.com/search/movie-reaction-gifs"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 rounded-lg bg-[#1B1E28] hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1"
              >
                <span>Tenor</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {localError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
          {localError}
        </p>
      )}

      {/* Hidden File Input (Photo + GIF) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Mobile-First Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
        <div className="flex items-center flex-wrap gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={processingFile}
            aria-label="Anexar foto"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#13151C] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            {processingFile ? (
              <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
            ) : (
              <ImageIcon className="w-4 h-4 text-rose-400" />
            )}
            <span className="hidden sm:inline">Foto</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActivePanel((p) => (p === 'emoji' ? 'none' : 'emoji'))
            }
            aria-label="Inserir emoji"
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              activePanel === 'emoji'
                ? 'bg-rose-600/20 border-rose-500/60 text-white'
                : 'bg-[#13151C] hover:bg-zinc-800 border-zinc-800 text-zinc-300'
            }`}
          >
            <Smile className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Emoji</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePanel((p) => (p === 'gif' ? 'none' : 'gif'))}
            aria-label="Adicionar GIF"
            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-bold tracking-wide inline-flex items-center justify-center transition-colors ${
              activePanel === 'gif'
                ? 'bg-rose-600/20 border-rose-500/60 text-white'
                : 'bg-[#13151C] hover:bg-zinc-800 border-zinc-800 text-zinc-300'
            }`}
          >
            GIF
          </button>

          <button
            type="button"
            onClick={() => setIsSpoiler((v) => !v)}
            aria-label="Marcar spoiler"
            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 transition-colors ${
              isSpoiler
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-[#13151C] border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Spoiler</span>
          </button>

          {!replyToLabel && userRating && userRating > 0 && (
            <button
              type="button"
              onClick={() => setIncludeRating((v) => !v)}
              className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                includeRating
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-[#13151C] border-zinc-800 text-zinc-400'
              }`}
            >
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span className="font-mono">{formatStarScore(userRating)}</span>
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={(!content.trim() && !mediaUrl) || submitting || processingFile}
          className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors ml-auto"
        >
          {submitting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>{submitLabel}</span>
        </button>
      </div>
    </form>
  );
};

export const ForumSection: React.FC<ForumSectionProps> = ({
  profile,
  itemKey,
  scopeType,
  scopeLabel,
  mediaTitle,
  seasonNumber,
  episodeNumber,
  userRating,
  onOpenUser,
}) => {
  const scopeKey = useMemo(
    () => buildForumScopeKey(itemKey, scopeType, seasonNumber, episodeNumber),
    [itemKey, scopeType, seasonNumber, episodeNumber]
  );

  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [reactions, setReactions] = useState<ForumReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [replyTarget, setReplyTarget] = useState<{
    rootPostId: string;
    replyToName: string;
    replyToUid: string;
  } | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    postId: string;
    authorUid: string;
    authorName: string;
  } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const blockedSet = useMemo(() => new Set(profile.blockedUids || []), [profile.blockedUids]);

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    setReplyTarget(null);

    const qPosts = query(
      collection(db, 'forumPosts'),
      where('scopeKey', '==', scopeKey)
    );
    const qReactions = query(
      collection(db, 'forumReactions'),
      where('scopeKey', '==', scopeKey)
    );

    const unsubPosts = onSnapshot(
      qPosts,
      (snap) => {
        const rows: ForumPost[] = [];
        snap.forEach((d) => rows.push(d.data() as ForumPost));
        setPosts(rows);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar comentários.');
        handleFirestoreError(err, OperationType.LIST, 'forumPosts');
      }
    );

    const unsubReactions = onSnapshot(
      qReactions,
      (snap) => {
        const rows: ForumReaction[] = [];
        snap.forEach((d) => rows.push(d.data() as ForumReaction));
        setReactions(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'forumReactions');
      }
    );

    return () => {
      unsubPosts();
      unsubReactions();
    };
  }, [scopeKey]);

  const reactionSummary = useMemo(() => {
    const map: Record<
      string,
      { likes: number; dislikes: number; myVote?: 'like' | 'dislike' }
    > = {};
    for (const r of reactions) {
      if (!map[r.postId]) map[r.postId] = { likes: 0, dislikes: 0 };
      if (r.type === 'like') map[r.postId].likes++;
      if (r.type === 'dislike') map[r.postId].dislikes++;
      if (r.uid === profile.uid) map[r.postId].myVote = r.type;
    }
    return map;
  }, [reactions, profile.uid]);

  const { rootPosts, repliesByParent, visibleCount } = useMemo(() => {
    const visible = posts.filter((p) => !blockedSet.has(p.authorId));
    const byId = new Set(visible.map((p) => p.id));
    const roots: ForumPost[] = [];
    const replies: Record<string, ForumPost[]> = {};

    for (const p of visible) {
      if (p.parentId && byId.has(p.parentId)) {
        if (!replies[p.parentId]) replies[p.parentId] = [];
        replies[p.parentId].push(p);
      } else {
        roots.push(p);
      }
    }

    // Root threads: newest first
    roots.sort(
      (a, b) =>
        (b.createdAt?.seconds || Date.now() / 1000) -
        (a.createdAt?.seconds || Date.now() / 1000)
    );
    // Replies inside a thread: oldest first (natural reading order)
    for (const key of Object.keys(replies)) {
      replies[key].sort(
        (a, b) =>
          (a.createdAt?.seconds || Date.now() / 1000) -
          (b.createdAt?.seconds || Date.now() / 1000)
      );
    }

    return { rootPosts: roots, repliesByParent: replies, visibleCount: visible.length };
  }, [posts, blockedSet]);

  const handleReact = async (postId: string, nextType: 'like' | 'dislike') => {
    const currentType = reactionSummary[postId]?.myVote;
    try {
      await toggleForumReaction({
        postId,
        scopeKey,
        uid: profile.uid,
        nextType,
        currentType,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao registrar reação.');
    }
  };

  const handleDelete = async (postId: string) => {
    setErrorMsg(null);
    try {
      await deleteForumPost(postId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover comentário.');
    }
  };

  const handleSaveEdit = async (postId: string) => {
    if (!editContent.trim() || editBusy) return;
    setEditBusy(true);
    setErrorMsg(null);
    try {
      await updateForumPost(postId, editContent, editSpoiler);
      setEditingPostId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao editar comentário.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleBlockAuthor = async (authorUid: string) => {
    setErrorMsg(null);
    try {
      await toggleBlockedUser(profile.uid, profile.blockedUids || [], authorUid);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao bloquear usuário.');
    }
  };

  const renderPostCard = (post: ForumPost, rootPostId: string, isReply = false) => {
    const hiddenSpoiler = post.spoiler && !revealedSpoilers[post.id];
    const isOwner = post.authorId === profile.uid;
    const isEditing = editingPostId === post.id;
    const stats = reactionSummary[post.id] || { likes: 0, dislikes: 0 };

    return (
      <article
        key={post.id}
        className={`rounded-2xl border p-3.5 space-y-2.5 ${
          isReply
            ? 'bg-[#171A23] border-zinc-800/80'
            : 'bg-[#1B1E28] border-zinc-800'
        }`}
      >
        {/* Author Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpenUser?.(post.authorId)}
              disabled={!onOpenUser}
              className="shrink-0 disabled:cursor-default"
              aria-label={`Ver perfil de ${post.authorName}`}
            >
              {post.authorPhotoURL ? (
                <img
                  src={post.authorPhotoURL}
                  alt={post.authorName}
                  referrerPolicy="no-referrer"
                  className={`${
                    isReply ? 'w-7 h-7' : 'w-8 h-8'
                  } rounded-full object-cover shrink-0 border border-zinc-700`}
                />
              ) : (
                <div
                  className={`${
                    isReply ? 'w-7 h-7 text-[11px]' : 'w-8 h-8 text-xs'
                  } rounded-full bg-rose-600/20 border border-rose-500/30 text-rose-300 font-bold flex items-center justify-center shrink-0`}
                >
                  {(post.authorName || '?').slice(0, 1).toUpperCase()}
                </div>
              )}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenUser?.(post.authorId)}
                  disabled={!onOpenUser}
                  className="text-xs font-semibold text-white hover:text-rose-400 disabled:hover:text-white truncate transition-colors"
                >
                  {post.authorName}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUser?.(post.authorId)}
                  disabled={!onOpenUser}
                  className="text-[11px] font-mono text-zinc-500 hover:text-zinc-300 disabled:hover:text-zinc-500 transition-colors"
                >
                  @{post.authorHandle}
                </button>
                <span className="text-[11px] text-zinc-500">·</span>
                <span className="text-[11px] text-zinc-500">
                  {formatRelativeDate(post.createdAt)}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {post.rating && post.rating > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-400">
                    <Star className="w-3 h-3 fill-amber-400" />
                    <span>{formatStarScore(post.rating)}</span>
                  </span>
                )}
                {isReply && post.replyToName && (
                  <span className="text-[11px] text-zinc-400">
                    em resposta a <strong className="text-zinc-300">{post.replyToName}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {isOwner ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPostId(post.id);
                    setEditContent(post.content || '');
                    setEditSpoiler(Boolean(post.spoiler));
                  }}
                  aria-label="Editar comentário"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(post.id)}
                  aria-label="Excluir comentário"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-zinc-800/80 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setReportTarget({
                      postId: post.id,
                      authorUid: post.authorId,
                      authorName: post.authorName,
                    })
                  }
                  aria-label="Denunciar comentário"
                  title="Denunciar"
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-amber-300 hover:bg-zinc-800/80 transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleBlockAuthor(post.authorId)}
                  aria-label={`Bloquear ${post.authorName}`}
                  title={`Bloquear ${post.authorName}`}
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-zinc-800/80 transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Content & Media (Spoiler-Aware / Inline Edit) */}
        {isEditing ? (
          <div className="space-y-2">
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              maxLength={1500}
              rows={3}
              className="w-full px-3 py-2 rounded-xl bg-[#13151C] border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-rose-500 resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditSpoiler((v) => !v)}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 ${
                  editSpoiler
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                    : 'bg-[#13151C] text-zinc-400 border border-zinc-800'
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Spoiler</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingPostId(null)}
                  className="min-h-[32px] px-3 rounded-lg bg-[#13151C] text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveEdit(post.id)}
                  disabled={editBusy || !editContent.trim()}
                  className="min-h-[32px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Salvar</span>
                </button>
              </div>
            </div>
          </div>
        ) : hiddenSpoiler ? (
          <button
            type="button"
            onClick={() =>
              setRevealedSpoilers((prev) => ({ ...prev, [post.id]: true }))
            }
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-2 hover:bg-amber-950/50 transition-colors text-left"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Este comentário contém spoiler. Toque para revelar.</span>
            </span>
            <Eye className="w-4 h-4 shrink-0" />
          </button>
        ) : (
          <div className="space-y-2.5">
            {post.content && (
              <p className="text-sm text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
                {post.content}
              </p>
            )}
            {post.mediaUrl && (
              <button
                type="button"
                onClick={() => setLightboxUrl(post.mediaUrl || null)}
                className="block rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 max-w-full hover:border-zinc-600 transition-colors"
              >
                <img
                  src={post.mediaUrl}
                  alt={post.mediaType === 'gif' ? 'GIF do comentário' : 'Foto do comentário'}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="max-h-72 w-auto object-contain"
                />
              </button>
            )}
            {post.spoiler && (
              <button
                type="button"
                onClick={() =>
                  setRevealedSpoilers((prev) => ({ ...prev, [post.id]: false }))
                }
                className="text-[11px] text-amber-300/80 hover:text-amber-200 inline-flex items-center gap-1"
              >
                <EyeOff className="w-3 h-3" />
                <span>Ocultar spoiler</span>
              </button>
            )}
          </div>
        )}

        {/* Reaction & Reply Bar (Mobile-First Touch Targets) */}
        <div className="flex items-center gap-1.5 pt-1 border-t border-zinc-800/70">
          <button
            type="button"
            onClick={() => handleReact(post.id, 'like')}
            aria-label="Curtir comentário"
            className={`min-h-[38px] px-3 rounded-xl text-xs font-mono inline-flex items-center gap-1.5 transition-colors ${
              stats.myVote === 'like'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                : 'bg-[#13151C] text-zinc-400 hover:text-zinc-200 border border-zinc-800/80'
            }`}
          >
            <ThumbsUp
              className={`w-3.5 h-3.5 ${
                stats.myVote === 'like' ? 'fill-emerald-400/30' : ''
              }`}
            />
            <span>{stats.likes}</span>
          </button>

          <button
            type="button"
            onClick={() => handleReact(post.id, 'dislike')}
            aria-label="Descurtir comentário"
            className={`min-h-[38px] px-3 rounded-xl text-xs font-mono inline-flex items-center gap-1.5 transition-colors ${
              stats.myVote === 'dislike'
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                : 'bg-[#13151C] text-zinc-400 hover:text-zinc-200 border border-zinc-800/80'
            }`}
          >
            <ThumbsDown
              className={`w-3.5 h-3.5 ${
                stats.myVote === 'dislike' ? 'fill-rose-400/30' : ''
              }`}
            />
            <span>{stats.dislikes}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setReplyTarget({
                rootPostId,
                replyToName: post.authorName,
                replyToUid: post.authorId,
              })
            }
            className="min-h-[38px] px-3 rounded-xl bg-[#13151C] hover:bg-zinc-800 border border-zinc-800/80 text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 ml-auto transition-colors"
          >
            <Reply className="w-3.5 h-3.5 text-rose-400" />
            <span>Responder</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <MessageSquare className="w-4 h-4 text-rose-400 shrink-0" />
        <span>{scopeLabel}</span>
        <span className="text-xs font-mono text-zinc-400">({visibleCount})</span>
      </div>

      {/* Main Composer */}
      <ForumComposer
        placeholder={
          scopeType === 'season'
            ? 'Escreva sua opinião sobre esta temporada...'
            : scopeType === 'episode'
            ? 'Escreva sua opinião sobre este episódio...'
            : itemKey.startsWith('tv:')
            ? 'Escreva sua opinião sobre a série...'
            : 'Escreva sua opinião sobre o filme...'
        }
        submitLabel="Publicar"
        userRating={userRating}
        onSubmit={async (data) => {
          await createForumPost({
            author: profile,
            itemKey,
            scopeType,
            seasonNumber,
            episodeNumber,
            ...data,
          });
        }}
      />

      {errorMsg && (
        <div className="rounded-xl bg-rose-950/40 border border-rose-500/40 p-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Feed */}
      {loading ? (
        <div className="py-8 flex items-center justify-center text-zinc-500">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : rootPosts.length === 0 ? (
        <div className="rounded-2xl bg-[#1B1E28]/50 border border-zinc-800/80 p-6 text-center space-y-1">
          <p className="text-sm font-medium text-zinc-300">
            Nenhum comentário por aqui ainda
          </p>
          <p className="text-xs text-zinc-500">
            Publique uma opinião, foto, GIF ou reação!
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {rootPosts.map((root) => {
            const threadReplies = repliesByParent[root.id] || [];
            const isReplyingHere = replyTarget?.rootPostId === root.id;

            return (
              <div key={root.id} className="space-y-2">
                {renderPostCard(root, root.id, false)}

                {(threadReplies.length > 0 || isReplyingHere) && (
                  <div className="ml-3 pl-3 border-l-2 border-zinc-800 space-y-2">
                    {threadReplies.map((reply) =>
                      renderPostCard(reply, root.id, true)
                    )}
                    {isReplyingHere && (
                      <ForumComposer
                        placeholder={`Escreva uma resposta para ${replyTarget.replyToName}...`}
                        submitLabel="Responder"
                        replyToLabel={replyTarget.replyToName}
                        autoFocus
                        onCancel={() => setReplyTarget(null)}
                        onSubmit={async (data) => {
                          await createForumPost({
                            author: profile,
                            itemKey,
                            scopeType,
                            seasonNumber,
                            episodeNumber,
                            parentId: root.id,
                            replyToName: replyTarget.replyToName,
                            replyToUid: replyTarget.replyToUid,
                            mediaTitle,
                            ...data,
                          });
                          setReplyTarget(null);
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Fullscreen Media Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Fechar imagem"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-full bg-zinc-900/90 border border-zinc-700 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Mídia ampliada"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <ReportModal
          reporterUid={profile.uid}
          targetType="forum_post"
          targetId={reportTarget.postId}
          targetAuthorUid={reportTarget.authorUid}
          label={`Comentário de ${reportTarget.authorName}`}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
};
