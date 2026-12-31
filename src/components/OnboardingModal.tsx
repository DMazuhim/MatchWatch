import React, { useEffect, useState } from 'react';
import { Check, ChevronRight, Film, Loader2, Search, Upload, X } from 'lucide-react';
import { discoverMedia, getTmdbImageUrl } from '../lib/tmdbClient';
import { completeOnboarding, toggleWatchedMedia, updateUserStreamings } from '../lib/userActions';
import { DEFAULT_FILTERS } from './FilterBar';
import { StreamingPicker } from './StreamingPicker';
import { TvTimeImportModal } from './TvTimeImportModal';
import type { MediaItem, UserMediaItem, UserProfile, WatchProvider } from '../types';

interface OnboardingModalProps {
  profile: UserProfile;
  providers: WatchProvider[];
  mediaMap: Map<string, UserMediaItem>;
  onClose: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  profile,
  providers,
  mediaMap,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedStreamings, setSelectedStreamings] = useState<number[]>(profile.streamingIds || []);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalog, setCatalog] = useState<MediaItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [pickedItems, setPickedItems] = useState<Map<string, MediaItem>>(new Map());
  const [saving, setSaving] = useState(false);
  const [showTvTime, setShowTvTime] = useState(false);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingCatalog(true);
      try {
        const res = await discoverMedia(
          { ...DEFAULT_FILTERS, query: searchQuery.trim() },
          selectedStreamings,
          1
        );
        if (!cancelled) setCatalog(res.results.slice(0, 18));
      } catch {
        if (!cancelled) setCatalog([]);
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    }, searchQuery.trim() ? 300 : 50);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step, searchQuery, selectedStreamings]);

  const togglePick = (item: MediaItem) => {
    setPickedItems((prev) => {
      const next = new Map(prev);
      if (next.has(item.itemKey)) {
        next.delete(item.itemKey);
      } else {
        next.set(item.itemKey, item);
      }
      return next;
    });
  };

  const handleSaveStep1 = async () => {
    setSaving(true);
    try {
      await updateUserStreamings(profile.uid, profile, selectedStreamings);
      setStep(2);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStep2 = async () => {
    setSaving(true);
    try {
      await Promise.all(
        Array.from(pickedItems.values()).map((item) =>
          toggleWatchedMedia(profile.uid, item, mediaMap.get(item.itemKey), true, 10)
        )
      );
      setStep(3);
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await completeOnboarding(profile.uid);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] bg-[#13151C] sm:rounded-3xl rounded-t-3xl border border-white/[0.08] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-rose-400">Passo {step} de 3</div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              {step === 1
                ? 'Quais streamings você assina?'
                : step === 2
                ? 'Escolha 5 filmes ou séries que você ama'
                : 'Quer importar seu histórico?'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1"
          >
            <span>Pular</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Usamos suas plataformas para filtrar o catálogo, os Sugeridos e o Match em Grupo.
              </p>
              <StreamingPicker
                label="Streamings"
                providers={providers}
                selectedIds={selectedStreamings}
                onToggle={(id) =>
                  setSelectedStreamings((prev) =>
                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                  )
                }
              />
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                <span>Eles já entram como assistidos (5★) para calibrar seus Sugeridos.</span>
                <span className="font-semibold text-rose-400 tabular-nums shrink-0">
                  {pickedItems.size} selecionado{pickedItems.size === 1 ? '' : 's'}
                </span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar um filme ou série favorita..."
                  className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              {loadingCatalog ? (
                <div className="py-10 flex items-center justify-center text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {catalog.map((item) => {
                    const selected = pickedItems.has(item.itemKey);
                    const poster = getTmdbImageUrl(item.posterPath, 'w342');
                    return (
                      <button
                        key={item.itemKey}
                        type="button"
                        onClick={() => togglePick(item)}
                        className={`relative rounded-xl overflow-hidden text-left transition-all ${
                          selected ? 'ring-2 ring-rose-500 scale-[0.98]' : 'hover:opacity-90'
                        }`}
                      >
                        <div className="aspect-[2/3] bg-[#1A1D26] relative">
                          {poster ? (
                            <img
                              src={poster}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-600">
                              <Film className="w-5 h-5" />
                            </div>
                          )}
                          {selected && (
                            <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </div>
                        <div className="pt-1 text-[11px] font-medium text-zinc-200 line-clamp-1">
                          {item.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="py-6 text-center space-y-5 max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-[#1A1D26] flex items-center justify-center mx-auto text-rose-400">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-white">
                  Traga seu histórico do TV Time
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Você pode enviar seus arquivos CSV exportados do TV Time agora ou fazer isso
                  quando quiser no seu Perfil.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTvTime(true)}
                className="min-h-[44px] px-5 rounded-xl bg-[#1A1D26] hover:bg-[#232734] border border-white/[0.08] text-xs font-semibold text-zinc-100 inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4 text-rose-400" />
                <span>Importar arquivos CSV</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="min-h-[42px] px-4 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-300"
            >
              Voltar
            </button>
          ) : (
            <span />
          )}

          {step === 1 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveStep1}
              className="min-h-[42px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <span>{saving ? 'Salvando...' : 'Continuar'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {step === 2 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveStep2}
              className="min-h-[42px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <span>
                {saving
                  ? 'Salvando...'
                  : pickedItems.size > 0
                  ? `Salvar ${pickedItems.size} e continuar`
                  : 'Pular este passo'}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {step === 3 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="min-h-[42px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
            >
              {saving ? 'Concluindo...' : 'Começar a explorar'}
            </button>
          )}
        </div>
      </div>

      {showTvTime && (
        <TvTimeImportModal
          uid={profile.uid}
          existingMap={mediaMap}
          onClose={() => setShowTvTime(false)}
        />
      )}
    </div>
  );
};
