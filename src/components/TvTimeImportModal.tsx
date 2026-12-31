import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Film,
  Loader2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { resolveMediaBatch } from '../lib/tmdbClient';
import {
  importTvTimeItemsToFirestore,
  parseTvTimeCsvFiles,
  type ParsedTvTimeSummary,
  type TvTimeResolvedWriteItem,
} from '../lib/tvTimeParser';
import type { UserMediaItem } from '../types';

interface TvTimeImportModalProps {
  uid: string;
  existingMap: Map<string, UserMediaItem>;
  onClose: () => void;
}

type ImportStage = 'select' | 'preview' | 'importing' | 'done';

export const TvTimeImportModal: React.FC<TvTimeImportModalProps> = ({
  uid,
  existingMap,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<ImportStage>('select');
  const [summary, setSummary] = useState<ParsedTvTimeSummary | null>(null);
  const [includeWantToWatch, setIncludeWantToWatch] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [progressCurrent, setProgressCurrent] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [currentLabel, setCurrentLabel] = useState('');

  const [importedCount, setImportedCount] = useState(0);
  const [unmatchedTitles, setUnmatchedTitles] = useState<string[]>([]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setError(null);
    try {
      const loaded = await Promise.all(
        fileList.map(async (f) => ({
          name: f.name,
          content: await f.text(),
        }))
      );
      const parsed = parseTvTimeCsvFiles(loaded);
      if (parsed.entries.length === 0) {
        setError(
          'Nenhum filme ou série assistida encontrado. Envie arquivos CSV exportados do TV Time (ex: tracking-prod-records.csv, tracking-prod-records-v2.csv ou user_tv_show_data.csv).'
        );
        return;
      }
      setSummary(parsed);
      setStage('preview');
    } catch {
      setError('Não foi possível ler os arquivos selecionados.');
    }
  };

  const handleStartImport = async () => {
    if (!summary) return;
    const targets = summary.entries.filter(
      (entry) => entry.watched || (includeWantToWatch && entry.wantToWatch)
    );
    if (targets.length === 0) return;

    setError(null);
    setStage('importing');
    setProgressCurrent(0);
    setProgressTotal(targets.length);
    setCurrentLabel('Buscando correspondências no catálogo...');

    const BATCH_SIZE = 20;
    const resolvedForWrite: TvTimeResolvedWriteItem[] = [];
    const misses: string[] = [];

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const chunk = targets.slice(i, i + BATCH_SIZE);
        setCurrentLabel(
          `Resolvendo ${Math.min(i + chunk.length, targets.length)} de ${targets.length} títulos...`
        );

        const batchResults = await resolveMediaBatch(
          chunk.map((entry) => ({
            key: entry.key,
            title: entry.title,
            mediaType: entry.mediaType,
            year: entry.year,
          }))
        );

        const byKey = new Map(chunk.map((c) => [c.key, c]));
        for (const res of batchResults) {
          const source = byKey.get(res.key);
          if (!source) continue;
          if (res.match) {
            resolvedForWrite.push({
              media: res.match,
              watched: source.watched,
              wantToWatch: source.wantToWatch,
              watchedEpisodesCount: source.watchedEpisodesCount,
              watchedEpisodes: source.watchedEpisodes,
              runtimeFallback: source.runtimeMinutes,
            });
          } else {
            misses.push(
              source.year ? `${source.title} (${source.year})` : source.title
            );
          }
        }

        setProgressCurrent(Math.min(i + chunk.length, targets.length));
      }

      setCurrentLabel('Salvando em Assistidos...');
      const count = await importTvTimeItemsToFirestore(
        uid,
        existingMap,
        resolvedForWrite,
        includeWantToWatch
      );

      setImportedCount(count);
      setUnmatchedTitles(misses);
      setStage('done');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro durante a importação do TV Time.'
      );
      setStage('preview');
    }
  };

  const progressPct =
    progressTotal > 0 ? Math.round((progressCurrent / progressTotal) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-6"
      onClick={stage === 'importing' ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl bg-[#13151C] border-t md:border border-zinc-800 shadow-2xl p-5 space-y-5"
      >
        <div className="md:hidden -mt-2 pb-1">
          <div className="w-10 h-1.5 bg-zinc-700 rounded-full mx-auto" />
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-rose-400 shrink-0" />
              <span>Importar do TV Time</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Envie um ou mais arquivos CSV exportados pelo TV Time para adicionar
              automaticamente filmes e séries aos seus Assistidos.
            </p>
          </div>
          {stage !== 'importing' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar importador"
              className="min-h-[40px] min-w-[40px] rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          onChange={handleFilesSelected}
          className="hidden"
        />

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* STAGE 1: SELECT FILES */}
        {stage === 'select' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[150px] rounded-2xl border-2 border-dashed border-zinc-700 hover:border-rose-500/70 bg-[#1B1E28]/60 hover:bg-[#1B1E28] transition-colors flex flex-col items-center justify-center gap-2.5 p-6 text-center"
            >
              <div className="w-11 h-11 rounded-full bg-rose-600/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
                <Upload className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-white">
                  Selecionar arquivos CSV
                </div>
                <div className="text-xs text-zinc-400">
                  Você pode enviar vários arquivos de uma só vez
                </div>
              </div>
            </button>

            <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-3.5 space-y-1.5 text-xs text-zinc-400">
              <div className="font-semibold text-zinc-200">Arquivos compatíveis:</div>
              <ul className="space-y-1 list-disc list-inside text-[11px] font-mono text-zinc-400">
                <li>tracking-prod-records.csv</li>
                <li>tracking-prod-records-v2.csv</li>
                <li>user_tv_show_data.csv</li>
                <li>rewatched_episode.csv</li>
                <li>seen_episode_source.csv</li>
              </ul>
            </div>
          </div>
        )}

        {/* STAGE 2: PREVIEW */}
        {stage === 'preview' && summary && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-3 space-y-0.5">
                <div className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                  <Film className="w-3.5 h-3.5 text-rose-400" />
                  <span>Filmes</span>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {summary.watchedMoviesCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-3 space-y-0.5">
                <div className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                  <Tv className="w-3.5 h-3.5 text-rose-400" />
                  <span>Séries</span>
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {summary.watchedSeriesCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-3 space-y-0.5">
                <div className="text-[11px] text-zinc-400">Episódios</div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {summary.totalEpisodesCount}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#1B1E28]/80 border border-zinc-800 p-3 space-y-1.5 text-xs">
              <div className="text-zinc-300 font-medium">
                {summary.filesProcessed.length}{' '}
                {summary.filesProcessed.length === 1 ? 'arquivo lido' : 'arquivos lidos'}
              </div>
              <p className="text-[11px] text-zinc-400">
                Formatos: {summary.detectedFormats.join(', ')}
              </p>
              {summary.skippedFollowOnlyMovies > 0 && (
                <p className="text-[11px] text-zinc-500">
                  Apenas títulos efetivamente assistidos entram em Assistidos (
                  {summary.skippedFollowOnlyMovies} seguidos sem marcação ignorados).
                </p>
              )}
            </div>

            {summary.wantToWatchMoviesCount > 0 && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#1B1E28] border border-zinc-800 cursor-pointer text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={includeWantToWatch}
                  onChange={(e) => setIncludeWantToWatch(e.target.checked)}
                  className="w-4 h-4 accent-rose-600 rounded"
                />
                <span>
                  Também importar {summary.wantToWatchMoviesCount}{' '}
                  {summary.wantToWatchMoviesCount === 1
                    ? 'filme salvo para assistir'
                    : 'filmes salvos para assistir'}{' '}
                  em Quero Assistir
                </span>
              </label>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={handleStartImport}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition-colors"
              >
                Importar para Assistidos
              </button>
              <button
                type="button"
                onClick={() => {
                  setSummary(null);
                  setStage('select');
                  setError(null);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
              >
                Trocar arquivos
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: IMPORTING */}
        {stage === 'importing' && (
          <div className="py-4 space-y-4">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
                <span>{currentLabel}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-white">
                {progressPct}%
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-rose-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <p className="text-[11px] text-zinc-500">
              Mantenha esta janela aberta até concluir a sincronização com o catálogo e
              seu perfil.
            </p>
          </div>
        )}

        {/* STAGE 4: DONE */}
        {stage === 'done' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  Importação concluída
                </div>
                <p className="text-xs text-zinc-300">
                  <span className="font-mono font-semibold text-emerald-300">
                    {importedCount}
                  </span>{' '}
                  {importedCount === 1
                    ? 'obra foi adicionada'
                    : 'obras foram adicionadas'}{' '}
                  ou atualizadas em Assistidos e já contam nas suas horas assistidas.
                </p>
              </div>
            </div>

            {unmatchedTitles.length > 0 && (
              <div className="rounded-xl bg-[#1B1E28] border border-zinc-800 p-3 space-y-1.5">
                <div className="text-xs font-medium text-zinc-300">
                  Não encontrados automaticamente ({unmatchedTitles.length}):
                </div>
                <div className="max-h-32 overflow-y-auto text-[11px] text-zinc-400 space-y-0.5">
                  {unmatchedTitles.slice(0, 30).map((t) => (
                    <div key={t} className="truncate">
                      · {t}
                    </div>
                  ))}
                  {unmatchedTitles.length > 30 && (
                    <div className="text-zinc-500">
                      e mais {unmatchedTitles.length - 30} título(s)
                    </div>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition-colors"
            >
              Concluir
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
