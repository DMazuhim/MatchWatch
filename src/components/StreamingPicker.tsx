import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  LayoutGrid,
  Search,
  X,
} from 'lucide-react';
import { getTmdbImageUrl } from '../lib/tmdbClient';
import type { WatchProvider } from '../types';

interface StreamingPickerProps {
  providers: WatchProvider[];
  selectedIds: number[];
  onToggle: (providerId: number) => void;
  label?: string;
  placeholder?: string;
  rightAction?: React.ReactNode;
}

export const StreamingPicker: React.FC<StreamingPickerProps> = ({
  providers,
  selectedIds,
  onToggle,
  label = 'Streamings',
  placeholder = 'Buscar ou escolher streaming...',
  rightAction,
}) => {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredProviders = useMemo(() => {
    if (!normalizedQuery) return providers;
    return providers.filter((p) => p.name.toLowerCase().includes(normalizedQuery));
  }, [providers, normalizedQuery]);

  const selectedProviders = useMemo(
    () =>
      selectedIds
        .map((id) => providers.find((p) => p.id === id))
        .filter((p): p is WatchProvider => Boolean(p)),
    [selectedIds, providers]
  );

  const handleOpenAllGrid = () => {
    setDropdownOpen(false);
    setShowGrid(true);
  };

  return (
    <div ref={containerRef} className="space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold text-zinc-100">{label}</span>
          {selectedIds.length > 0 && (
            <span className="text-xs text-zinc-400 tabular-nums">
              {selectedIds.length} selecionados
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {showGrid && (
            <button
              type="button"
              onClick={() => setShowGrid(false)}
              className="text-xs text-zinc-400 hover:text-white font-medium"
            >
              Recolher grade
            </button>
          )}
          {rightAction}
        </div>
      </div>

      {/* Searchable Dropdown Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!dropdownOpen) setDropdownOpen(true);
          }}
          placeholder={placeholder}
          className="w-full min-h-[44px] pl-10 pr-16 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500 transition-colors"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca de streaming"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDropdownOpen((v) => !v)}
            aria-label={dropdownOpen ? 'Fechar lista de streamings' : 'Abrir lista de streamings'}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Searchable Enum Dropdown with "Ver todos" first */}
        {dropdownOpen && (
          <div className="mt-1.5 rounded-xl bg-[#181B24] border border-white/[0.08] shadow-2xl overflow-hidden z-30 relative">
            <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.05]">
              {/* First option: Ver todos (opens grid) */}
              <button
                type="button"
                onClick={handleOpenAllGrid}
                className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left bg-[#202430] hover:bg-[#272C3A] text-zinc-100 transition-colors"
              >
                <span className="inline-flex items-center gap-2.5 text-xs font-semibold">
                  <LayoutGrid className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Ver todos</span>
                </span>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {providers.length} opções
                </span>
              </button>

              {filteredProviders.length === 0 ? (
                <div className="px-4 py-5 text-center text-xs text-zinc-400">
                  Nenhum streaming encontrado para &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filteredProviders.map((prov) => {
                  const active = selectedIds.includes(prov.id);
                  return (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => onToggle(prov.id)}
                      className={`w-full min-h-[46px] px-3.5 py-2 flex items-center gap-3 text-left transition-colors ${
                        active
                          ? 'bg-white/[0.07] text-white'
                          : 'hover:bg-white/[0.04] text-zinc-300'
                      }`}
                    >
                      {prov.logoPath ? (
                        <img
                          src={getTmdbImageUrl(prov.logoPath, 'w185')}
                          alt={prov.name}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-md object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-md bg-zinc-700 shrink-0" />
                      )}
                      <span className="text-xs font-medium flex-1 truncate">{prov.name}</span>
                      {active && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Selected Compact Strip — calm neutral surface, zero repeated red borders */}
      {selectedProviders.length > 0 && !showGrid && (
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedProviders.map((prov) => (
            <button
              key={prov.id}
              type="button"
              onClick={() => onToggle(prov.id)}
              title={`Remover ${prov.name}`}
              className="min-h-[34px] pl-1.5 pr-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              {prov.logoPath && (
                <img
                  src={getTmdbImageUrl(prov.logoPath, 'w185')}
                  alt={prov.name}
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded object-cover shrink-0"
                />
              )}
              <span>{prov.name}</span>
              <X className="w-3 h-3 text-zinc-500 hover:text-zinc-200 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* Expanded Full Logo Grid (opened via "Ver todos") */}
      {showGrid && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1">
          {filteredProviders.map((prov) => {
            const active = selectedIds.includes(prov.id);
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => onToggle(prov.id)}
                className={`min-h-[50px] p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                  active
                    ? 'bg-white/[0.11] text-white'
                    : 'bg-[#1A1D26] text-zinc-300 hover:bg-[#222633]'
                }`}
              >
                {prov.logoPath ? (
                  <img
                    src={getTmdbImageUrl(prov.logoPath, 'w185')}
                    alt={prov.name}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-zinc-700 shrink-0" />
                )}
                <span className="text-xs font-medium leading-tight line-clamp-2 flex-1">
                  {prov.name}
                </span>
                {active && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
