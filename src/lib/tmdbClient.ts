import type {
  DirectProviderLink,
  EpisodeCredits,
  GenreOption,
  MediaFilters,
  MediaFullDetails,
  MediaItem,
  MediaType,
  PersonDetail,
  SeasonDetail,
  SuggestionsResponse,
  UserMediaItem,
  WatchProvider,
} from '../types';

export interface TmdbConfigResponse {
  genres: GenreOption[];
  movieGenres: GenreOption[];
  tvGenres: GenreOption[];
  providers: WatchProvider[];
}

export interface TmdbDiscoverResponse {
  results: MediaItem[];
  page: number;
  totalPages: number;
}

export async function checkApiHealth(): Promise<{ ok: boolean; tmdbConfigured: boolean }> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    return { ok: false, tmdbConfigured: false };
  }
  return res.json();
}

export async function fetchTmdbConfig(): Promise<TmdbConfigResponse> {
  const res = await fetch('/api/tmdb/config');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Falha ao carregar configurações do TMDB' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export async function discoverMedia(
  filters: MediaFilters,
  userStreamingIds: number[],
  page = 1
): Promise<TmdbDiscoverResponse> {
  const params = new URLSearchParams();
  params.set('mediaType', filters.mediaType);
  if (filters.query.trim()) params.set('query', filters.query.trim());
  if (filters.genreIds.length > 0) params.set('genres', filters.genreIds.join(','));

  const effectiveProviders = filters.onlyMyStreamings
    ? userStreamingIds
    : filters.providerIds;
  if (effectiveProviders.length > 0) {
    params.set('providers', effectiveProviders.join(','));
  }

  if (filters.minRating > 0) params.set('minRating', String(filters.minRating));
  if (filters.yearFrom > 1900) params.set('yearFrom', String(filters.yearFrom));
  if (filters.yearTo > 1900) params.set('yearTo', String(filters.yearTo));

  if (filters.runtimeBucket === 'short') {
    params.set('runtimeMax', '90');
  } else if (filters.runtimeBucket === 'medium') {
    params.set('runtimeMin', '90');
    params.set('runtimeMax', '125');
  } else if (filters.runtimeBucket === 'long') {
    params.set('runtimeMin', '125');
  }

  params.set('sortBy', filters.sortBy);
  params.set('page', String(page));

  const res = await fetch(`/api/tmdb/discover?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao buscar catálogo no TMDB' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export async function fetchMediaDetails(
  mediaType: MediaType,
  tmdbId: number
): Promise<MediaFullDetails> {
  const res = await fetch(`/api/tmdb/details/${mediaType}/${tmdbId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao carregar detalhes' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export async function fetchDirectWatchLinks(
  mediaType: MediaType,
  tmdbId: number,
  title: string,
  originalTitle?: string
): Promise<Record<string, DirectProviderLink>> {
  try {
    const params = new URLSearchParams();
    if (title) params.set('title', title);
    if (originalTitle) params.set('originalTitle', originalTitle);
    const res = await fetch(`/api/tmdb/watch-links/${mediaType}/${tmdbId}?${params.toString()}`);
    if (!res.ok) return {};
    const data = (await res.json()) as { links?: Record<string, DirectProviderLink> };
    return data.links || {};
  } catch {
    return {};
  }
}

export async function fetchSeasonDetails(
  tmdbId: number,
  seasonNumber: number
): Promise<SeasonDetail> {
  const res = await fetch(`/api/tmdb/tv/${tmdbId}/season/${seasonNumber}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao carregar episódios' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export async function fetchEpisodeCredits(
  tmdbId: number,
  seasonNumber: number,
  episodeNumber: number
): Promise<EpisodeCredits> {
  const res = await fetch(
    `/api/tmdb/tv/${tmdbId}/season/${seasonNumber}/episode/${episodeNumber}/credits`
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao carregar elenco do episódio' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export interface ResolveBatchRequestItem {
  key: string;
  title: string;
  mediaType: MediaType;
  year?: string;
}

export interface ResolveBatchResultItem {
  key: string;
  title: string;
  mediaType: MediaType;
  match: MediaItem | null;
}

export async function resolveMediaBatch(
  items: ResolveBatchRequestItem[]
): Promise<ResolveBatchResultItem[]> {
  const res = await fetch('/api/tmdb/resolve-batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao buscar títulos no TMDB' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  const data = (await res.json()) as { results?: ResolveBatchResultItem[] };
  return data.results || [];
}

export async function fetchPersonDetail(personId: number): Promise<PersonDetail> {
  const res = await fetch(`/api/tmdb/person/${personId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao carregar perfil do artista' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export async function fetchSuggestions(params: {
  watchedItems: UserMediaItem[];
  excludeKeys: string[];
  mediaTypeFilter: 'all' | 'movie' | 'tv';
  streamingIds: number[];
  onlyMyStreamings: boolean;
}): Promise<SuggestionsResponse> {
  const seeds = params.watchedItems.slice(0, 150).map((item) => ({
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    title: item.title,
    userRating: item.userRating || 0,
    voteAverage: item.voteAverage || 0,
    runtime: item.runtime || 0,
    genreIds: item.genreIds || [],
    genres: item.genres || [],
  }));

  const res = await fetch('/api/tmdb/suggestions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seeds,
      excludeKeys: params.excludeKeys.slice(0, 1500),
      mediaTypeFilter: params.mediaTypeFilter,
      streamingIds: params.streamingIds,
      onlyMyStreamings: params.onlyMyStreamings,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erro ao calcular sugestões' }));
    throw new Error(err.message || 'TMDB_ERROR');
  }
  return res.json();
}

export function getTmdbImageUrl(path: string | undefined | null, size: 'w185' | 'w342' | 'w500' | 'w780' | 'original' = 'w500'): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

export function formatRuntime(minutes: number, mediaType: 'movie' | 'tv', seasons = 0): string {
  if (mediaType === 'tv') {
    const ep = minutes > 0 ? `${minutes}min/ep` : 'Série';
    return seasons > 0 ? `${ep} · ${seasons} temp.` : ep;
  }
  if (!minutes || minutes <= 0) return 'Duração N/D';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

export function formatDateBR(dateStr: string | undefined): string {
  if (!dateStr) return 'Data N/D';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const monthIdx = Number(parts[1]) - 1;
  const monthLabel = months[monthIdx] || parts[1];
  return `${parts[2]} ${monthLabel} ${parts[0]}`;
}

export function matchesClientFilters(
  item: MediaItem,
  filters: MediaFilters,
  userStreamingIds: number[]
): boolean {
  if (filters.mediaType !== 'all' && item.mediaType !== filters.mediaType) return false;
  if (filters.query.trim()) {
    const q = filters.query.trim().toLowerCase();
    if (!item.title.toLowerCase().includes(q) && !item.overview.toLowerCase().includes(q)) {
      return false;
    }
  }
  if (filters.minRating > 0 && item.voteAverage < filters.minRating) return false;
  if (filters.genreIds.length > 0 && !filters.genreIds.some((g) => item.genreIds.includes(g))) {
    return false;
  }
  const activeProviders = filters.onlyMyStreamings ? userStreamingIds : filters.providerIds;
  if (activeProviders.length > 0 && !activeProviders.some((p) => item.providerIds.includes(p))) {
    return false;
  }
  if (filters.yearFrom > 1900 || filters.yearTo > 1900) {
    const yr = Number((item.releaseDate || '').slice(0, 4)) || 0;
    if (filters.yearFrom > 1900 && yr < filters.yearFrom) return false;
    if (filters.yearTo > 1900 && yr > filters.yearTo) return false;
  }
  if (filters.runtimeBucket !== 'all' && item.runtime > 0) {
    if (filters.runtimeBucket === 'short' && item.runtime > 90) return false;
    if (filters.runtimeBucket === 'medium' && (item.runtime < 90 || item.runtime > 125)) return false;
    if (filters.runtimeBucket === 'long' && item.runtime < 125) return false;
  }
  return true;
}
