import React, { useState } from 'react';
import {
  Clock,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { StreamingPicker } from './StreamingPicker';
import type { GenreOption, MediaFilters, WatchProvider } from '../types';

interface FilterBarProps {
  filters: MediaFilters;
  onChange: (next: MediaFilters) => void;
  genres: GenreOption[];
  providers: WatchProvider[];
  userStreamingIds: number[];
  showSearch?: boolean;
  showSort?: boolean;
  onOpenStreamingSettings?: () => void;
}

export const DEFAULT_FILTERS: MediaFilters = {
  mediaType: 'all',
  query: '',
  genreIds: [],
  providerIds: [],
  onlyMyStreamings: false,
  minRating: 0,
  yearFrom: 0,
  yearTo: 0,
  runtimeBucket: 'all',
  sortBy: 'popularity.desc',
};

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  onChange,
  genres,
  providers,
  userStreamingIds,
  showSearch = true,
  showSort = true,
  onOpenStreamingSettings,
}) => {
  const [expanded, setExpanded] = useState(false);

  const activeSummaryLabels: string[] = [];
  if (filters.mediaType === 'movie') activeSummaryLabels.push('Filmes');
  if (filters.mediaType === 'tv') activeSummaryLabels.push('Séries');
  if (filters.onlyMyStreamings) activeSummaryLabels.push('Meus streamings');
  else if (filters.providerIds.length > 0) {
    activeSummaryLabels.push(`${filters.providerIds.length} streaming${filters.providerIds.length > 1 ? 's' : ''}`);
  }
  if (filters.genreIds.length > 0) {
    activeSummaryLabels.push(`${filters.genreIds.length} gênero${filters.genreIds.length > 1 ? 's' : ''}`);
  }
  if (filters.minRating > 0) activeSummaryLabels.push(`Nota ${filters.minRating}+`);
  if (filters.yearFrom > 0 || filters.yearTo > 0) {
    activeSummaryLabels.push(`${filters.yearFrom || '…'}–${filters.yearTo || '…'}`);
  }
  if (filters.runtimeBucket !== 'all') {
    const labelMap = { short: 'Até 1h30', medium: '1h30–2h05', long: '+2h05' } as const;
    activeSummaryLabels.push(labelMap[filters.runtimeBucket]);
  }

  const activeFilterCount =
    (filters.mediaType !== 'all' ? 1 : 0) +
    filters.genreIds.length +
    (filters.onlyMyStreamings ? 1 : filters.providerIds.length) +
    (filters.minRating > 0 ? 1 : 0) +
    (filters.yearFrom > 0 || filters.yearTo > 0 ? 1 : 0) +
    (filters.runtimeBucket !== 'all' ? 1 : 0);

  const toggleGenre = (id: number) => {
    const exists = filters.genreIds.includes(id);
    onChange({
      ...filters,
      genreIds: exists
        ? filters.genreIds.filter((g) => g !== id)
        : [...filters.genreIds, id],
    });
  };

  const toggleProvider = (id: number) => {
    const baseIds = filters.onlyMyStreamings ? userStreamingIds : filters.providerIds;
    const exists = baseIds.includes(id);
    onChange({
      ...filters,
      onlyMyStreamings: false,
      providerIds: exists
        ? baseIds.filter((p) => p !== id)
        : [...baseIds, id],
    });
  };

  const resetAll = () => {
    onChange({ ...DEFAULT_FILTERS, query: filters.query });
  };

  return (
    <div className="space-y-2.5">
      {/* Single-Row Compact Control Strip */}
      <div className="flex items-center gap-2">
        {showSearch && (
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => onChange({ ...filters, query: e.target.value })}
              placeholder="Buscar filmes ou séries..."
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-[#13151C] border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 transition-colors"
            />
            {filters.query && (
              <button
                type="button"
                onClick={() => onChange({ ...filters, query: '' })}
                aria-label="Limpar busca"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Media Type Segmented Buttons (desktop inline; mobile inside Mais filtros) */}
        <div
          className={`${
            showSearch ? 'hidden md:flex' : 'flex'
          } items-center p-1 rounded-xl bg-[#151821] shrink-0`}
        >
          {(
            [
              { value: 'all', label: 'Todos' },
              { value: 'movie', label: 'Filmes' },
              { value: 'tv', label: 'Séries' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ ...filters, mediaType: opt.value })}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filters.mediaType === opt.value
                  ? 'bg-rose-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* My Streamings Quick Toggle (desktop inline; mobile inside Mais filtros) */}
        <button
          type="button"
          onClick={() => {
            if (userStreamingIds.length === 0 && onOpenStreamingSettings) {
              onOpenStreamingSettings();
              return;
            }
            onChange({
              ...filters,
              onlyMyStreamings: !filters.onlyMyStreamings,
              providerIds: [],
            });
          }}
          className={`hidden md:flex min-h-[44px] px-3.5 rounded-xl text-xs font-medium items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            filters.onlyMyStreamings
              ? 'bg-zinc-100 text-zinc-950'
              : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E]'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0" />
          <span>
            Meus Streamings
            {userStreamingIds.length > 0 ? ` (${userStreamingIds.length})` : ''}
          </span>
        </button>

        {/* Expandable "Mais filtros" Trigger */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={`min-h-[44px] px-3.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            expanded || activeFilterCount > 0
              ? 'bg-white/[0.12] text-white'
              : 'bg-[#151821] text-zinc-300 hover:bg-[#1E222E]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
          <span>{expanded ? 'Fechar filtros' : 'Mais filtros'}</span>
          {activeFilterCount > 0 && (
            <span className="tabular-nums text-rose-400">({activeFilterCount})</span>
          )}
        </button>
      </div>

      {/* Compact Active Filters Summary (when collapsed) */}
      {!expanded && activeSummaryLabels.length > 0 && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 px-0.5">
          <span className="truncate">
            Filtros: <span className="text-zinc-200">{activeSummaryLabels.join(' · ')}</span>
          </span>
          <button
            type="button"
            onClick={resetAll}
            className="text-rose-400 hover:text-rose-300 font-medium whitespace-nowrap shrink-0"
          >
            Limpar
          </button>
        </div>
      )}

      {/* Expandable Filter Panel */}
      {expanded && (
        <div className="rounded-2xl bg-[#13151C] p-5 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.06] pb-3">
            <h3 className="text-sm font-semibold text-white">Filtros</h3>
            <div className="flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Limpar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Fechar filtros"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile Quick Controls: Tipo + Meus Streamings */}
          <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-zinc-800/70">
            {showSearch && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-zinc-400 block">Tipo</label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#1B1E28] border border-zinc-800">
                  {(
                    [
                      { value: 'all', label: 'Todos' },
                      { value: 'movie', label: 'Filmes' },
                      { value: 'tv', label: 'Séries' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChange({ ...filters, mediaType: opt.value })}
                      className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        filters.mediaType === opt.value
                          ? 'bg-rose-600 text-white'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400 block">Atalho</label>
              <button
                type="button"
                onClick={() => {
                  if (userStreamingIds.length === 0 && onOpenStreamingSettings) {
                    onOpenStreamingSettings();
                    return;
                  }
                  onChange({
                    ...filters,
                    onlyMyStreamings: !filters.onlyMyStreamings,
                    providerIds: [],
                  });
                }}
                className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition-colors ${
                  filters.onlyMyStreamings
                    ? 'bg-rose-600/15 border-rose-500 text-rose-300'
                    : 'bg-[#1B1E28] border-zinc-800 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <Tv className="w-4 h-4 shrink-0" />
                <span>
                  Apenas meus streamings
                  {userStreamingIds.length > 0 ? ` (${userStreamingIds.length})` : ''}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Minimum Rating */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-amber-400" />
                <span>Nota mínima</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[0, 6, 7, 8, 9].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => onChange({ ...filters, minRating: score })}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-mono tabular-nums transition-colors ${
                      filters.minRating === score
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#1B1E28] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {score === 0 ? 'Todas' : `${score}+`}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                <span>Duração</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Qualquer' },
                    { id: 'short', label: 'Até 1h30' },
                    { id: 'medium', label: '1h30–2h05' },
                    { id: 'long', label: '+2h05' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onChange({ ...filters, runtimeBucket: b.id })}
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      filters.runtimeBucket === b.id
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#1B1E28] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Release Year Range */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400">Ano de lançamento</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1920}
                  max={2030}
                  placeholder="De (ex: 2015)"
                  value={filters.yearFrom || ''}
                  onChange={(e) =>
                    onChange({ ...filters, yearFrom: Number(e.target.value) || 0 })
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-800 text-xs font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <span className="text-zinc-500 text-xs">–</span>
                <input
                  type="number"
                  min={1920}
                  max={2030}
                  placeholder="Até (ex: 2026)"
                  value={filters.yearTo || ''}
                  onChange={(e) =>
                    onChange({ ...filters, yearTo: Number(e.target.value) || 0 })
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-800 text-xs font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {/* Sort By */}
            {showSort && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-zinc-400">Ordenar por</label>
                <select
                  value={filters.sortBy}
                  onChange={(e) =>
                    onChange({
                      ...filters,
                      sortBy: e.target.value as MediaFilters['sortBy'],
                    })
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#1B1E28] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                >
                  <option value="popularity.desc">Mais populares</option>
                  <option value="vote_average.desc">Melhor nota</option>
                  <option value="primary_release_date.desc">Lançamentos recentes</option>
                </select>
              </div>
            )}
          </div>

          {/* Genres */}
          {genres.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400 block">Gêneros</label>
              <div className="flex flex-wrap gap-1.5">
                {genres.map((g) => {
                  const active = filters.genreIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGenre(g.id)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-rose-600 text-white'
                          : 'bg-[#1B1E28] text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {g.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Streaming Providers (searchable enum + Ver todos grid) */}
          {providers.length > 0 && (
            <StreamingPicker
              providers={providers}
              selectedIds={filters.onlyMyStreamings ? userStreamingIds : filters.providerIds}
              onToggle={toggleProvider}
              label="Streamings"
              rightAction={
                onOpenStreamingSettings ? (
                  <button
                    type="button"
                    onClick={onOpenStreamingSettings}
                    className="text-xs text-rose-400 hover:text-rose-300 font-medium whitespace-nowrap"
                  >
                    Editar meus
                  </button>
                ) : undefined
              }
            />
          )}
        </div>
      )}
    </div>
  );
};
