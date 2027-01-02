import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Check,
  Film,
  Link2,
  Pencil,
  Plus,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { publishSharedList } from '../lib/sharedLists';
import { matchesClientFilters } from '../lib/tmdbClient';
import { copyToClipboardSafe } from '../lib/watchLinks';
import { DEFAULT_FILTERS, FilterBar } from './FilterBar';
import { MediaCard } from './MediaCard';
import { TvTimeImportModal } from './TvTimeImportModal';
import type {
  GenreOption,
  MediaFilters,
  MediaItem,
  UserList,
  UserMediaItem,
  UserProfile,
  WatchProvider,
} from '../types';

interface ListsAndWatchedViewProps {
  mode: 'lists' | 'watched';
  embedded?: boolean;
  profile?: UserProfile;
  lists: UserList[];
  mediaItems: UserMediaItem[];
  mediaMap: Map<string, UserMediaItem>;
  genres: GenreOption[];
  providers: WatchProvider[];
  userStreamingIds: number[];
  onOpenDetail: (item: MediaItem) => void;
  onToggleWantToWatch: (item: MediaItem) => void;
  onToggleList?: (item: MediaItem, listId: string) => Promise<void>;
  onToggleWatched: (item: MediaItem) => void;
  onCreateList: (name: string) => Promise<void>;
  onRenameList: (listId: string, name: string) => Promise<void>;
  onDeleteList: (list: UserList) => Promise<void>;
  onOpenStreamingSettings: () => void;
  onGoToExplore: () => void;
  onOpenWrapped?: () => void;
  uid?: string;
}

export const ListsAndWatchedView: React.FC<ListsAndWatchedViewProps> = ({
  mode,
  embedded = false,
  profile,
  lists,
  mediaItems,
  mediaMap,
  genres,
  providers,
  userStreamingIds,
  onOpenDetail,
  onToggleWantToWatch,
  onToggleList,
  onToggleWatched,
  onCreateList,
  onRenameList,
  onDeleteList,
  onOpenStreamingSettings,
  onGoToExplore,
  onOpenWrapped,
  uid,
}) => {
  const [selectedListId, setSelectedListId] = useState<string>('quero_assistir');
  const [newListName, setNewListName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [filters, setFilters] = useState<MediaFilters>(DEFAULT_FILTERS);
  const [showTvTimeImport, setShowTvTimeImport] = useState(false);
  const [sharingList, setSharingList] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const activeList = useMemo(
    () => lists.find((l) => l.id === selectedListId) || lists[0],
    [lists, selectedListId]
  );

  const sourceItems = useMemo(() => {
    if (mode === 'watched') {
      return mediaItems.filter((item) => item.watched);
    }
    if (!activeList) return [];
    return mediaItems.filter((item) => item.listIds.includes(activeList.id));
  }, [mode, mediaItems, activeList]);

  const filteredItems = useMemo(() => {
    const out = sourceItems.filter((item) =>
      matchesClientFilters(item, filters, userStreamingIds)
    );
    if (filters.sortBy === 'vote_average.desc') {
      return [...out].sort((a, b) => b.voteAverage - a.voteAverage);
    }
    if (filters.sortBy === 'primary_release_date.desc') {
      return [...out].sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
    }
    return out;
  }, [sourceItems, filters, userStreamingIds]);

  const watchedStats = useMemo(() => {
    const watched = mediaItems.filter((i) => i.watched);
    const totalMinutes = watched.reduce((acc, i) => {
      if (i.mediaType === 'tv' && i.watchedEpisodesCount && i.watchedEpisodesCount > 0) {
        return acc + (i.runtime || 0) * i.watchedEpisodesCount;
      }
      return acc + (i.runtime || 0);
    }, 0);
    const rated = watched.filter((i) => (i.userRating || 0) > 0);
    const avgUserScore =
      rated.length > 0
        ? rated.reduce((acc, i) => acc + (i.userRating || 0), 0) / rated.length
        : 0;
    return {
      count: watched.length,
      hours: Math.round(totalMinutes / 60),
      avgUserScore,
    };
  }, [mediaItems]);

  const handleShareActiveList = async () => {
    if (!profile || !activeList || sharingList) return;
    setSharingList(true);
    setShareError(null);
    try {
      const { url } = await publishSharedList({
        profile,
        list: activeList,
        items: sourceItems,
      });
      await copyToClipboardSafe(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Erro ao gerar link compartilhável.');
    } finally {
      setSharingList(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    await onCreateList(newListName.trim());
    setNewListName('');
    setShowCreateForm(false);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingListId || !renameValue.trim()) return;
    await onRenameList(renamingListId, renameValue.trim());
    setRenamingListId(null);
    setRenameValue('');
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="space-y-0.5">
          {!embedded && (
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              {mode === 'watched' ? 'Assistidos' : 'Minhas listas'}
            </h1>
          )}
          <p className={embedded ? 'text-sm text-zinc-400' : 'text-xs text-zinc-400'}>
            {mode === 'watched'
              ? 'Histórico do que você já viu, com notas e duração.'
              : 'Escolha qualquer lista para usar no Match em Grupo.'}
          </p>
        </div>

        {mode === 'watched' && (
          <div className="flex flex-wrap items-center gap-5 sm:gap-7 text-sm">
            <div className="space-y-0.5">
              <div className="text-xs text-zinc-400">Assistidos</div>
              <div className="tabular-nums font-semibold text-white">
                {watchedStats.count}
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="text-xs text-zinc-400">Tempo total</div>
              <div className="tabular-nums font-semibold text-white">
                {watchedStats.hours}h
              </div>
            </div>
            {watchedStats.avgUserScore > 0 && (
              <div className="space-y-0.5">
                <div className="text-xs text-zinc-400">Sua média</div>
                <div className="tabular-nums font-semibold text-white inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400/90 text-amber-400/90" />
                  {(watchedStats.avgUserScore / 2).toFixed(1)}/5
                </div>
              </div>
            )}
            {onOpenWrapped && watchedStats.count > 0 && (
              <button
                type="button"
                onClick={onOpenWrapped}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Resumo {new Date().getFullYear()}</span>
              </button>
            )}
            {uid && (
              <button
                type="button"
                onClick={() => setShowTvTimeImport(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-rose-400" />
                <span>Importar TV Time</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Lists Selector & Collapsible Creator (when in lists mode) */}
      {mode === 'lists' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {lists.map((list) => {
              const count = mediaItems.filter((i) => i.listIds.includes(list.id)).length;
              const isSelected = activeList?.id === list.id;
              return (
                <div key={list.id} className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedListId(list.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5 shrink-0" />
                    <span>{list.name}</span>
                    <span className="tabular-nums opacity-75">{count}</span>
                  </button>

                  {isSelected && !list.isDefaultWantToWatch && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingListId(list.id);
                          setRenameValue(list.name);
                        }}
                        aria-label="Renomear lista"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-[#151821] hover:bg-[#1E222E] text-zinc-400 hover:text-white transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteList(list)}
                        aria-label="Excluir lista"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-[#151821] hover:bg-[#1E222E] text-zinc-400 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                showCreateForm
                  ? 'bg-white/[0.1] text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-[#151821]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova lista</span>
            </button>

            {profile && activeList && sourceItems.length > 0 && (
              <button
                type="button"
                onClick={handleShareActiveList}
                disabled={sharingList}
                className="min-h-[38px] px-3 rounded-xl bg-[#151821] hover:bg-[#1E222E] text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ml-auto"
              >
                {shareCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 text-rose-400" />
                )}
                <span>{shareCopied ? 'Link copiado' : sharingList ? 'Gerando...' : 'Compartilhar link'}</span>
              </button>
            )}
          </div>

          {shareError && (
            <p className="text-xs text-rose-400">{shareError}</p>
          )}

          {renamingListId && (
            <form onSubmit={handleRenameSubmit} className="flex gap-2 max-w-md">
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                maxLength={60}
                placeholder="Novo nome da lista"
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 text-xs font-medium text-white"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => setRenamingListId(null)}
                className="min-h-[42px] px-3 rounded-xl bg-zinc-800 text-xs text-zinc-300"
              >
                Cancelar
              </button>
            </form>
          )}

          {showCreateForm && (
            <form onSubmit={handleCreate} className="flex gap-2 max-w-md">
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                maxLength={60}
                autoFocus
                placeholder="Ex: Maratona Sci-Fi, Comédia..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#13151C] border border-zinc-700 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={!newListName.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                Criar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  setNewListName('');
                }}
                className="min-h-[42px] px-3 rounded-xl bg-zinc-800 text-xs text-zinc-300 shrink-0"
              >
                Fechar
              </button>
            </form>
          )}
        </div>
      )}

      {/* Filters */}
      <FilterBar
        filters={filters}
        onChange={setFilters}
        genres={genres}
        providers={providers}
        userStreamingIds={userStreamingIds}
        onOpenStreamingSettings={onOpenStreamingSettings}
      />

      {/* Grid or Empty State */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-[#13151C] p-10 text-center space-y-4">
          <Film className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">
              {sourceItems.length === 0
                ? mode === 'watched'
                  ? 'Nenhum título assistido ainda'
                  : `A lista "${activeList?.name || 'Quero Assistir'}" está vazia`
                : 'Nenhum título corresponde aos filtros'}
            </h3>
            <p className="text-xs text-zinc-400">
              {sourceItems.length === 0
                ? 'Explore filmes e séries para adicionar às suas listas ou marcar como assistido.'
                : 'Tente limpar alguns filtros para visualizar seus títulos salvos.'}
            </p>
          </div>
          {sourceItems.length === 0 && (
            <button
              type="button"
              onClick={onGoToExplore}
              className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors"
            >
              Explorar catálogo
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-7">
          {filteredItems.map((item) => (
            <MediaCard
              key={item.itemKey}
              item={item}
              userItem={mediaMap.get(item.itemKey)}
              userStreamingIds={userStreamingIds}
              allProviders={providers}
              lists={lists}
              variant={mode === 'watched' ? 'watched' : 'default'}
              onOpenDetail={onOpenDetail}
              onToggleWantToWatch={onToggleWantToWatch}
              onToggleList={onToggleList}
              onToggleWatched={onToggleWatched}
            />
          ))}
        </div>
      )}

      {showTvTimeImport && uid && (
        <TvTimeImportModal
          uid={uid}
          existingMap={mediaMap}
          onClose={() => setShowTvTimeImport(false)}
        />
      )}
    </section>
  );
};
