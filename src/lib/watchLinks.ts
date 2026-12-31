import type { DirectProviderLink, MediaType, WatchProvider } from '../types';

const RAVE_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.wemesh.android';

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function normalizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getTmdbWatchUrl(mediaType: MediaType, tmdbId: number): string {
  return `https://www.themoviedb.org/${mediaType}/${tmdbId}/watch?locale=BR`;
}

function normalizeProviderAlias(name: string): string {
  const lower = (name || '').toLowerCase();
  if (lower.includes('netflix')) return 'netflix';
  if (lower.includes('prime') || lower.includes('amazon')) return 'prime';
  if (lower.includes('disney')) return 'disney';
  if (lower.includes('max') && !lower.includes('cinemax')) return 'max';
  if (lower.includes('globoplay')) return 'globoplay';
  if (lower.includes('paramount')) return 'paramount';
  if (lower.includes('apple')) return 'apple';
  if (lower.includes('crunchyroll')) return 'crunchyroll';
  if (lower.includes('claro')) return 'claro';
  if (lower.includes('mubi')) return 'mubi';
  if (lower.includes('telecine')) return 'telecine';
  if (lower.includes('looke')) return 'looke';
  if (lower.includes('star+') || lower.includes('star plus')) return 'starplus';
  if (lower.includes('oldflix')) return 'oldflix';
  if (lower.includes('youtube')) return 'youtube';
  if (lower.includes('google play')) return 'googleplay';
  return lower.replace(/[^a-z0-9]/g, '');
}

export function resolveDirectProviderUrl(
  provider: WatchProvider,
  providerLinks?: Record<string, DirectProviderLink>
): string | null {
  if (!providerLinks) return null;
  const byId = providerLinks[String(provider.id)];
  const alias = normalizeProviderAlias(provider.name);
  const byName = alias ? providerLinks[`name:${alias}`] : undefined;
  const entry = byId || byName;
  if (!entry) return null;
  if (isAndroidDevice() && entry.deeplinkUrl) {
    return normalizeSafeHttpUrl(entry.deeplinkUrl) || normalizeSafeHttpUrl(entry.webUrl);
  }
  return normalizeSafeHttpUrl(entry.webUrl);
}

export function getStreamingWatchUrl(
  provider: WatchProvider,
  title: string,
  mediaType: MediaType,
  tmdbId: number,
  providerLinks?: Record<string, DirectProviderLink>
): string {
  const direct = resolveDirectProviderUrl(provider, providerLinks);
  if (direct) return direct;

  const q = encodeURIComponent(title.trim());

  switch (provider.id) {
    case 8:
    case 1796:
      return `https://www.netflix.com/search?q=${q}`;
    case 9:
    case 10:
    case 119:
    case 2100:
      return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`;
    case 337:
      return `https://www.disneyplus.com/search?q=${q}`;
    case 384:
    case 1899:
      return `https://play.max.com/search?q=${q}`;
    case 307:
      return `https://globoplay.globo.com/busca/?q=${q}`;
    case 531:
      return `https://www.paramountplus.com/br/search/?q=${q}`;
    case 2:
    case 350:
      return `https://tv.apple.com/br/search?term=${q}`;
    case 283:
      return `https://www.crunchyroll.com/pt-br/search?q=${q}`;
    case 167:
      return `https://www.clarotvmais.com.br/buscar?q=${q}`;
    case 11:
      return `https://mubi.com/pt/search/films?query=${q}`;
    case 227:
      return `https://www.telecine.com.br/busca?q=${q}`;
    case 484:
      return `https://www.oldflix.com.br/search?q=${q}`;
    case 559:
      return `https://www.looke.com.br/search?query=${q}`;
    case 619:
      return `https://www.starplus.com/search?q=${q}`;
    case 3:
      return `https://play.google.com/store/search?q=${q}&c=movies`;
    case 192:
      return `https://www.youtube.com/results?search_query=${q}`;
    default:
      break;
  }

  const lower = (provider.name || '').toLowerCase();
  if (lower.includes('netflix')) return `https://www.netflix.com/search?q=${q}`;
  if (lower.includes('prime') || lower.includes('amazon')) {
    return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`;
  }
  if (lower.includes('disney')) return `https://www.disneyplus.com/search?q=${q}`;
  if (lower.includes('max')) return `https://play.max.com/search?q=${q}`;
  if (lower.includes('globoplay')) return `https://globoplay.globo.com/busca/?q=${q}`;
  if (lower.includes('paramount')) return `https://www.paramountplus.com/br/search/?q=${q}`;
  if (lower.includes('apple')) return `https://tv.apple.com/br/search?term=${q}`;
  if (lower.includes('crunchyroll')) return `https://www.crunchyroll.com/pt-br/search?q=${q}`;
  if (lower.includes('claro')) return `https://www.clarotvmais.com.br/buscar?q=${q}`;
  if (lower.includes('mubi')) return `https://mubi.com/pt/search/films?query=${q}`;
  if (lower.includes('telecine')) return `https://www.telecine.com.br/busca?q=${q}`;
  if (lower.includes('looke')) return `https://www.looke.com.br/search?query=${q}`;
  if (lower.includes('youtube')) return `https://www.youtube.com/results?search_query=${q}`;
  if (lower.includes('google play')) {
    return `https://play.google.com/store/search?q=${q}&c=movies`;
  }

  return getTmdbWatchUrl(mediaType, tmdbId);
}

export function getRaveLaunchUrl(): string {
  if (isAndroidDevice()) {
    return `intent://open#Intent;scheme=rave;package=com.wemesh.android;S.browser_fallback_url=${encodeURIComponent(
      RAVE_PLAY_STORE_URL
    )};end`;
  }
  return 'https://rave.io';
}

export async function copyToClipboardSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}
