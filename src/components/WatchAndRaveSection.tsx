import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Link2, Share2, Tv } from 'lucide-react';
import { fetchDirectWatchLinks, getTmdbImageUrl } from '../lib/tmdbClient';
import {
  copyToClipboardSafe,
  getRaveLaunchUrl,
  getStreamingWatchUrl,
  getTmdbWatchUrl,
  isAndroidDevice,
  normalizeSafeHttpUrl,
  resolveDirectProviderUrl,
} from '../lib/watchLinks';
import type { DirectProviderLink, MediaType, WatchProvider } from '../types';

interface WatchAndRaveSectionProps {
  title: string;
  originalTitle?: string;
  mediaType: MediaType;
  tmdbId: number;
  providers: WatchProvider[];
  providerLinks?: Record<string, DirectProviderLink>;
  userStreamingIds: number[];
  showHeading?: boolean;
  compact?: boolean;
}

export const WatchAndRaveSection: React.FC<WatchAndRaveSectionProps> = ({
  title,
  originalTitle,
  mediaType,
  tmdbId,
  providers,
  providerLinks,
  userStreamingIds,
  showHeading = true,
  compact = false,
}) => {
  const [customLink, setCustomLink] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fetchedLinks, setFetchedLinks] = useState<Record<string, DirectProviderLink>>({});

  const effectiveLinks =
    providerLinks && Object.keys(providerLinks).length > 0 ? providerLinks : fetchedLinks;

  useEffect(() => {
    if (providers.length === 0) return;
    if (providerLinks && Object.keys(providerLinks).length > 0) return;
    let cancelled = false;
    fetchDirectWatchLinks(mediaType, tmdbId, title, originalTitle).then((links) => {
      if (!cancelled) setFetchedLinks(links);
    });
    return () => {
      cancelled = true;
    };
  }, [mediaType, tmdbId, title, originalTitle, providers.length, providerLinks]);

  const isAndroid = isAndroidDevice();
  const raveUrl = getRaveLaunchUrl();
  const tmdbWatchUrl = getTmdbWatchUrl(mediaType, tmdbId);
  const safeCustomUrl = normalizeSafeHttpUrl(customLink);
  const firstDirectUrl = providers
    .map((p) => resolveDirectProviderUrl(p, effectiveLinks))
    .find((u): u is string => Boolean(u));
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const triggerFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleOpenRave = () => {
    const payload = safeCustomUrl || firstDirectUrl || title;
    copyToClipboardSafe(payload).then((ok) => {
      if (ok) {
        triggerFeedback(
          safeCustomUrl || firstDirectUrl
            ? 'Link direto copiado para colar no Rave.'
            : 'Título copiado para buscar no Rave.'
        );
      }
    });
  };

  const handleShareToRave = async () => {
    const shareUrl = safeCustomUrl || firstDirectUrl || tmdbWatchUrl;
    try {
      await navigator.share({
        title,
        text: title,
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className={compact ? 'space-y-3 text-left' : 'space-y-3.5'}>
      {showHeading && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-zinc-400">
            Onde assistir no Brasil
          </h3>
          {providers.length > 0 && (
            <a
              href={tmdbWatchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1 transition-colors"
            >
              <span>Ver todas</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {providers.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {providers.map((prov) => {
            const owned = userStreamingIds.includes(prov.id);
            const url = getStreamingWatchUrl(
              prov,
              title,
              mediaType,
              tmdbId,
              effectiveLinks
            );
            const isDirect = Boolean(resolveDirectProviderUrl(prov, effectiveLinks));
            return (
              <a
                key={prov.id}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  isDirect
                    ? `Abrir "${title}" direto em ${prov.name}`
                    : `Buscar "${title}" em ${prov.name}`
                }
                className={`min-h-[42px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs transition-colors ${
                  owned
                    ? 'bg-white/[0.1] hover:bg-white/[0.15] text-white'
                    : 'bg-[#1A1D26] hover:bg-[#232734] text-zinc-300'
                }`}
              >
                {prov.logoPath && (
                  <img
                    src={getTmdbImageUrl(prov.logoPath, 'w185')}
                    alt={prov.name}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-md object-cover shrink-0"
                  />
                )}
                <span className="font-medium">{prov.name}</span>
                {owned && (
                  <span className="text-[11px] text-rose-400 hidden sm:inline">
                    · seu
                  </span>
                )}
                <ExternalLink className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              </a>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-zinc-500">
            Nenhum streaming por assinatura listado no catálogo BR.
          </p>
          <a
            href={tmdbWatchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Ver opções no TMDB</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* Unified Action Row (Abrir no Rave, Enviar link, Colar link) */}
      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
        <a
          href={raveUrl}
          target={isAndroid ? undefined : '_blank'}
          rel="noopener noreferrer"
          onClick={handleOpenRave}
          className="min-h-[42px] px-4 rounded-xl bg-[#1F2330] hover:bg-[#272C3A] border border-white/[0.08] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap flex-1 sm:flex-initial"
        >
          <Tv className="w-4 h-4 shrink-0" />
          <span>Abrir no Rave</span>
        </a>

        {canNativeShare && (
          <button
            type="button"
            onClick={handleShareToRave}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#1A1D26] hover:bg-[#232734] text-xs font-medium text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap flex-1 sm:flex-initial"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>Enviar link</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowLinkInput((v) => !v)}
          className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap flex-1 sm:flex-initial ${
            showLinkInput || safeCustomUrl
              ? 'bg-white/[0.12] text-white'
              : 'bg-[#1A1D26] hover:bg-[#232734] text-zinc-300'
          }`}
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span>{safeCustomUrl ? 'Link salvo' : 'Colar link'}</span>
        </button>
      </div>

      {feedback && (
        <p className="text-xs text-zinc-300 inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{feedback}</span>
        </p>
      )}

      {showLinkInput && (
        <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
          <input
            type="url"
            value={customLink}
            onChange={(e) => setCustomLink(e.target.value)}
            placeholder="Cole o link do filme/série no streaming (https://...)"
            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#1A1D26] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
          />
          {safeCustomUrl && (
            <a
              href={safeCustomUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Abrir link</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};
