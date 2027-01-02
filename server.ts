import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TMDB_BASE = 'https://api.themoviedb.org/3';
const PORT = Number(process.env.PORT || 3000);

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

function getCached<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (memoryCache.size > 800) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getTmdbAuth(): { token: string | null; apiKey: string | null } {
  const token = process.env.TMDB_READ_TOKEN?.trim() || null;
  const apiKey = process.env.TMDB_API_KEY?.trim() || null;
  return { token, apiKey };
}

async function tmdbFetch<T>(endpoint: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const { token, apiKey } = getTmdbAuth();
  if (!token && !apiKey) {
    const err = new Error('TMDB_NOT_CONFIGURED');
    (err as Error & { code?: string }).code = 'TMDB_NOT_CONFIGURED';
    throw err;
  }

  const url = new URL(`${TMDB_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  if (!token && apiKey) {
    url.searchParams.set('api_key', apiKey);
  }

  const cacheKey = url.toString();
  const cached = getCached<T>(cacheKey);
  if (cached) return cached;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url.toString(), { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`TMDB ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as T;
  setCached(cacheKey, data);
  return data;
}

interface TmdbProviderRaw {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
}

interface TmdbGenreRaw {
  id: number;
  name: string;
}

interface NormalizedProvider {
  id: number;
  name: string;
  logoPath: string;
}

interface NormalizedMedia {
  itemKey: string;
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  overview: string;
  posterPath: string;
  backdropPath: string;
  voteAverage: number;
  releaseDate: string;
  runtime: number;
  numberOfSeasons: number;
  genreIds: number[];
  genres: string[];
  providerIds: number[];
  providerNames: string[];
  providers: NormalizedProvider[];
  popularity: number;
}

interface TmdbCastRaw {
  id: number;
  name: string;
  character?: string;
  profile_path?: string | null;
  order?: number;
}

interface TmdbCrewRaw {
  id: number;
  name: string;
  job?: string;
  department?: string;
  profile_path?: string | null;
}

interface TmdbSeasonRaw {
  season_number: number;
  name?: string;
  episode_count?: number;
  air_date?: string | null;
  poster_path?: string | null;
  overview?: string;
}

interface TmdbCreatorRaw {
  id: number;
  name: string;
  profile_path?: string | null;
}

interface TmdbEpisodeRaw {
  id: number;
  episode_number: number;
  name?: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
  runtime?: number | null;
  vote_average?: number;
}

interface TmdbDetailRaw {
  id: number;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  tagline?: string;
  status?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  runtime?: number | null;
  episode_run_time?: number[];
  last_episode_to_air?: { runtime?: number | null } | null;
  next_episode_to_air?: {
    season_number?: number;
    episode_number?: number;
    name?: string;
    air_date?: string | null;
  } | null;
  number_of_seasons?: number;
  number_of_episodes?: number;
  genres?: TmdbGenreRaw[];
  popularity?: number;
  created_by?: TmdbCreatorRaw[];
  seasons?: TmdbSeasonRaw[];
  credits?: {
    cast?: TmdbCastRaw[];
    crew?: TmdbCrewRaw[];
  };
  aggregate_credits?: {
    cast?: Array<{
      id: number;
      name: string;
      roles?: Array<{ character?: string; episode_count?: number }>;
      profile_path?: string | null;
      order?: number;
      total_episode_count?: number;
    }>;
    crew?: Array<{
      id: number;
      name: string;
      jobs?: Array<{ job?: string; episode_count?: number }>;
      department?: string;
      profile_path?: string | null;
      total_episode_count?: number;
    }>;
  };
  videos?: {
    results?: Array<{
      key?: string;
      name?: string;
      site?: string;
      type?: string;
      iso_639_1?: string;
      official?: boolean;
    }>;
  };
  'watch/providers'?: {
    results?: {
      BR?: {
        flatrate?: TmdbProviderRaw[];
        free?: TmdbProviderRaw[];
        ads?: TmdbProviderRaw[];
      };
    };
  };
}

interface PersonCredit {
  id: number;
  name: string;
  role: string;
  profilePath: string;
}

interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string;
  posterPath: string;
  overview: string;
}

interface DirectProviderLink {
  webUrl: string;
  deeplinkUrl?: string;
}

interface NormalizedMediaFull extends NormalizedMedia {
  originalTitle: string;
  tagline: string;
  status: string;
  numberOfEpisodes?: number;
  nextEpisodeToAir?: {
    seasonNumber: number;
    episodeNumber: number;
    name: string;
    airDate: string;
  } | null;
  trailerKey?: string;
  trailerName?: string;
  providerLinks?: Record<string, DirectProviderLink>;
  cast: PersonCredit[];
  directors: PersonCredit[];
  writers: PersonCredit[];
  seasons: SeasonSummary[];
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function safeHttpsUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const decoded = decodeHtmlEntities(raw.trim());
  try {
    const parsed = new URL(decoded);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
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

const JUSTWATCH_QUERY = `query GetDirectOffers($country: Country!, $language: Language!, $first: Int!, $filter: TitleFilter) {
  popularTitles(country: $country, first: $first, filter: $filter) {
    edges {
      node {
        content(country: $country, language: $language) {
          externalIds { tmdbId }
        }
        offers(country: $country, platform: WEB) {
          monetizationType
          standardWebURL
          deeplinkURL(platform: ANDROID)
          package { packageId clearName }
        }
      }
    }
  }
}`;

interface JustWatchOffer {
  monetizationType?: string;
  standardWebURL?: string | null;
  deeplinkURL?: string | null;
  package?: { packageId?: number; clearName?: string };
}

interface JustWatchEdge {
  node?: {
    content?: { externalIds?: { tmdbId?: string | number | null } };
    offers?: JustWatchOffer[];
  };
}

async function fetchDirectWatchLinks(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  titles: string[]
): Promise<Record<string, DirectProviderLink>> {
  const cacheKey = `directlinks:${mediaType}_${tmdbId}`;
  const cached = getCached<Record<string, DirectProviderLink>>(cacheKey);
  if (cached) return cached;

  const uniqueTitles = Array.from(
    new Set(titles.map((t) => (t || '').trim()).filter((t) => t.length > 0))
  ).slice(0, 2);

  if (uniqueTitles.length === 0) return {};

  const priority: Record<string, number> = {
    FLATRATE: 5,
    FREE: 4,
    ADS: 3,
    RENT: 2,
    BUY: 1,
  };

  let matchedOffers: JustWatchOffer[] = [];
  const objectType = mediaType === 'tv' ? 'SHOW' : 'MOVIE';

  for (const searchQuery of uniqueTitles) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch('https://apis.justwatch.com/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          query: JUSTWATCH_QUERY,
          variables: {
            country: 'BR',
            language: 'pt',
            first: 8,
            filter: {
              searchQuery,
              objectTypes: [objectType],
            },
          },
        }),
      });
      clearTimeout(timeout);

      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        data?: { popularTitles?: { edges?: JustWatchEdge[] } };
      };
      const edges = json.data?.popularTitles?.edges || [];
      const exact = edges.find(
        (e) => String(e.node?.content?.externalIds?.tmdbId || '') === String(tmdbId)
      );
      if (exact?.node?.offers && exact.node.offers.length > 0) {
        matchedOffers = exact.node.offers;
        break;
      }
    } catch {
      // Non-fatal: fallback to standard links
    }
  }

  const scored = new Map<string, { score: number; link: DirectProviderLink }>();
  for (const offer of matchedOffers) {
    const webUrl = safeHttpsUrl(offer.standardWebURL);
    if (!webUrl) continue;
    const deeplinkUrl = safeHttpsUrl(offer.deeplinkURL) || undefined;
    const score = priority[String(offer.monetizationType || '').toUpperCase()] || 0;
    const pkgId = offer.package?.packageId;
    const clearName = offer.package?.clearName || '';
    const link: DirectProviderLink = deeplinkUrl ? { webUrl, deeplinkUrl } : { webUrl };

    const keys: string[] = [];
    if (pkgId && Number.isFinite(pkgId)) keys.push(String(pkgId));
    if (clearName) {
      const alias = normalizeProviderAlias(clearName);
      if (alias) keys.push(`name:${alias}`);
    }

    for (const k of keys) {
      const prev = scored.get(k);
      if (!prev || score > prev.score) {
        scored.set(k, { score, link });
      }
    }
  }

  const result: Record<string, DirectProviderLink> = {};
  scored.forEach((v, k) => {
    result[k] = v.link;
  });

  setCached(cacheKey, result, 1000 * 60 * 60 * 6);
  return result;
}

interface NormalizedSeasonDetail {
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string;
  posterPath: string;
  episodes: Array<{
    id: number;
    episodeNumber: number;
    name: string;
    overview: string;
    stillPath: string;
    airDate: string;
    runtime: number;
    voteAverage: number;
  }>;
}

async function fetchOptionalTmdbData<T>(
  endpoint: string,
  params: Record<string, string | number | undefined>
): Promise<T | undefined> {
  try {
    return await tmdbFetch<T>(endpoint, params);
  } catch (error) {
    console.error(`Failed to load supplemental TMDB data from ${endpoint}:`, error);
    return undefined;
  }
}

async function enrichMediaItem(tmdbId: number, mediaType: 'movie' | 'tv'): Promise<NormalizedMedia | null> {
  const itemKey = `${mediaType}_${tmdbId}`;
  const cached = getCached<NormalizedMedia>(`enriched:${itemKey}`);
  if (cached) return cached;

  try {
    const detail = await tmdbFetch<TmdbDetailRaw>(`/${mediaType}/${tmdbId}`, {
      language: 'pt-BR',
      append_to_response: 'watch/providers',
    });

    const br = detail['watch/providers']?.results?.BR;
    const rawProviders = [
      ...(br?.flatrate || []),
      ...(br?.free || []),
      ...(br?.ads || []),
    ];

    const seenProviderIds = new Set<number>();
    const providers: NormalizedProvider[] = [];
    for (const p of rawProviders) {
      if (!seenProviderIds.has(p.provider_id)) {
        seenProviderIds.add(p.provider_id);
        providers.push({
          id: p.provider_id,
          name: p.provider_name,
          logoPath: p.logo_path || '',
        });
      }
    }

    const epRuntime =
      (Array.isArray(detail.episode_run_time) && detail.episode_run_time.length > 0
        ? detail.episode_run_time[0]
        : null) ||
      detail.last_episode_to_air?.runtime ||
      (mediaType === 'tv' ? 45 : 0);

    const runtime = mediaType === 'movie' ? (detail.runtime || 0) : (epRuntime || 45);
    const genresList = detail.genres || [];

    const normalized: NormalizedMedia = {
      itemKey,
      tmdbId: detail.id,
      mediaType,
      title: detail.title || detail.name || 'Sem título',
      overview: detail.overview || '',
      posterPath: detail.poster_path || '',
      backdropPath: detail.backdrop_path || '',
      voteAverage: Number((detail.vote_average || 0).toFixed(1)),
      releaseDate: detail.release_date || detail.first_air_date || '',
      runtime: Math.max(0, Math.round(runtime)),
      numberOfSeasons: detail.number_of_seasons || 0,
      genreIds: genresList.map((g) => g.id),
      genres: genresList.map((g) => g.name),
      providerIds: providers.map((p) => p.id),
      providerNames: providers.map((p) => p.name),
      providers,
      popularity: detail.popularity || 0,
    };

    setCached(`enriched:${itemKey}`, normalized, 1000 * 60 * 60);
    return normalized;
  } catch {
    return null;
  }
}

async function fetchFullMediaDetails(
  tmdbId: number,
  mediaType: 'movie' | 'tv'
): Promise<NormalizedMediaFull> {
  const itemKey = `${mediaType}_${tmdbId}`;
  const cached = getCached<NormalizedMediaFull>(`full:${itemKey}`);
  if (cached) return cached;

  try {
    const detail = await tmdbFetch<TmdbDetailRaw>(`/${mediaType}/${tmdbId}`, {
      language: 'pt-BR',
    });
    const [tvCredits, movieCredits, videos, watchProviders] = await Promise.all([
      mediaType === 'tv'
        ? fetchOptionalTmdbData<TmdbDetailRaw['aggregate_credits']>(
            `/tv/${tmdbId}/aggregate_credits`,
            { language: 'pt-BR' }
          )
        : Promise.resolve(undefined),
      mediaType === 'movie'
        ? fetchOptionalTmdbData<TmdbDetailRaw['credits']>(`/movie/${tmdbId}/credits`, {
            language: 'pt-BR',
          })
        : Promise.resolve(undefined),
      fetchOptionalTmdbData<TmdbDetailRaw['videos']>(`/${mediaType}/${tmdbId}/videos`, {
        language: 'pt-BR',
        include_video_language: 'pt,en,null',
      }),
      fetchOptionalTmdbData<TmdbDetailRaw['watch/providers']>(
        `/${mediaType}/${tmdbId}/watch/providers`,
        { watch_region: 'BR' }
      ),
    ]);
    detail.aggregate_credits = tvCredits;
    detail.credits = movieCredits;
    detail.videos = videos;
    detail['watch/providers'] = watchProviders;

    const br = detail['watch/providers']?.results?.BR;
    const rawProviders = [
      ...(br?.flatrate || []),
      ...(br?.free || []),
      ...(br?.ads || []),
    ];

    const seenProviderIds = new Set<number>();
    const providers: NormalizedProvider[] = [];
    for (const p of rawProviders) {
      if (!seenProviderIds.has(p.provider_id)) {
        seenProviderIds.add(p.provider_id);
        providers.push({
          id: p.provider_id,
          name: p.provider_name,
          logoPath: p.logo_path || '',
        });
      }
    }

    const epRuntime =
      (Array.isArray(detail.episode_run_time) && detail.episode_run_time.length > 0
        ? detail.episode_run_time[0]
        : null) ||
      detail.last_episode_to_air?.runtime ||
      (mediaType === 'tv' ? 45 : 0);

    const runtime = mediaType === 'movie' ? (detail.runtime || 0) : (epRuntime || 45);
    const genresList = detail.genres || [];

    const cast: PersonCredit[] =
      mediaType === 'tv' && detail.aggregate_credits?.cast
        ? detail.aggregate_credits.cast
            .slice()
            .sort((a, b) => (b.total_episode_count ?? 0) - (a.total_episode_count ?? 0))
            .slice(0, 20)
            .map((c) => ({
              id: c.id,
              name: c.name,
              role: c.roles?.[0]?.character || 'Elenco',
              profilePath: c.profile_path || '',
            }))
        : (detail.credits?.cast || [])
            .slice()
            .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
            .slice(0, 20)
            .map((c) => ({
              id: c.id,
              name: c.name,
              role: c.character || 'Elenco',
              profilePath: c.profile_path || '',
            }));

    const seenDirectors = new Set<number>();
    const directors: PersonCredit[] = [];
    const seenWriters = new Set<number>();
    const writers: PersonCredit[] = [];
    const writerJobs = new Set([
      'writer',
      'screenplay',
      'story',
      'teleplay',
      'novel',
      'original story',
      'series composition',
    ]);

    const pushCrewMember = (
      id: number,
      name: string,
      rawJob: string,
      profilePath: string
    ) => {
      const job = rawJob.toLowerCase();
      if (job === 'director' || job === 'series director' || job === 'showrunner') {
        if (!seenDirectors.has(id)) {
          seenDirectors.add(id);
          directors.push({
            id,
            name,
            role: job === 'showrunner' ? 'Showrunner' : 'Diretor(a)',
            profilePath,
          });
        }
      }
      if (writerJobs.has(job) && !seenWriters.has(id)) {
        seenWriters.add(id);
        const rolePt =
          job === 'screenplay' || job === 'teleplay'
            ? 'Roteiro'
            : job === 'story' || job === 'original story'
            ? 'História'
            : job === 'novel'
            ? 'Obra original'
            : 'Escritor(a)';
        writers.push({
          id,
          name,
          role: rolePt,
          profilePath,
        });
      }
    };

    if (mediaType === 'tv') {
      for (const creator of detail.created_by || []) {
        if (!seenDirectors.has(creator.id)) {
          seenDirectors.add(creator.id);
          directors.push({
            id: creator.id,
            name: creator.name,
            role: 'Criador(a)',
            profilePath: creator.profile_path || '',
          });
        }
      }
    }

    if (mediaType === 'tv' && detail.aggregate_credits?.crew) {
      const sortedAggCrew = detail.aggregate_credits.crew
        .slice()
        .sort((a, b) => (b.total_episode_count ?? 0) - (a.total_episode_count ?? 0));
      for (const person of sortedAggCrew) {
        for (const j of person.jobs || []) {
          pushCrewMember(
            person.id,
            person.name,
            j.job || '',
            person.profile_path || ''
          );
        }
      }
    } else {
      for (const person of detail.credits?.crew || []) {
        pushCrewMember(
          person.id,
          person.name,
          person.job || '',
          person.profile_path || ''
        );
      }
    }

    const seasons: SeasonSummary[] =
      mediaType === 'tv'
        ? (detail.seasons || [])
            .filter((s) => (s.episode_count || 0) > 0)
            .sort((a, b) => {
              // Regular seasons first (1, 2, 3...), specials (0) last
              if (a.season_number === 0) return 1;
              if (b.season_number === 0) return -1;
              return a.season_number - b.season_number;
            })
            .map((s) => ({
              seasonNumber: s.season_number,
              name:
                s.name ||
                (s.season_number === 0 ? 'Especiais' : `Temporada ${s.season_number}`),
              episodeCount: s.episode_count || 0,
              airDate: s.air_date || '',
              posterPath: s.poster_path || '',
              overview: s.overview || '',
            }))
        : [];

    const rawVideos = (detail.videos?.results || []).filter(
      (v) => v.site === 'YouTube' && Boolean(v.key) && (v.type === 'Trailer' || v.type === 'Teaser')
    );
    rawVideos.sort((a, b) => {
      const score = (v: typeof rawVideos[number]) =>
        (v.type === 'Trailer' ? 10 : 0) +
        (v.official ? 5 : 0) +
        (v.iso_639_1 === 'pt' ? 4 : v.iso_639_1 === 'en' ? 2 : 0);
      return score(b) - score(a);
    });
    const bestVideo = rawVideos[0];
    const nextEpRaw = detail.next_episode_to_air;

    const titlePt = detail.title || detail.name || 'Sem título';
    const originalTitle = detail.original_title || detail.original_name || '';
    const providerLinks = await fetchDirectWatchLinks(detail.id, mediaType, [
      titlePt,
      originalTitle,
    ]);

    const normalized: NormalizedMediaFull = {
      itemKey,
      tmdbId: detail.id,
      mediaType,
      title: titlePt,
      originalTitle,
      tagline: detail.tagline || '',
      status: detail.status || '',
      overview: detail.overview || '',
      posterPath: detail.poster_path || '',
      backdropPath: detail.backdrop_path || '',
      voteAverage: Number((detail.vote_average || 0).toFixed(1)),
      releaseDate: detail.release_date || detail.first_air_date || '',
      runtime: Math.max(0, Math.round(runtime)),
      numberOfSeasons: detail.number_of_seasons || 0,
      numberOfEpisodes: detail.number_of_episodes || 0,
      nextEpisodeToAir:
        nextEpRaw && nextEpRaw.season_number !== undefined && nextEpRaw.episode_number !== undefined
          ? {
              seasonNumber: nextEpRaw.season_number,
              episodeNumber: nextEpRaw.episode_number,
              name: nextEpRaw.name || `Episódio ${nextEpRaw.episode_number}`,
              airDate: nextEpRaw.air_date || '',
            }
          : null,
      ...(bestVideo?.key
        ? {
            trailerKey: bestVideo.key,
            trailerName: bestVideo.name || 'Trailer oficial',
          }
        : {}),
      genreIds: genresList.map((g) => g.id),
      genres: genresList.map((g) => g.name),
      providerIds: providers.map((p) => p.id),
      providerNames: providers.map((p) => p.name),
      providers,
      providerLinks,
      popularity: detail.popularity || 0,
      cast,
      directors: directors.slice(0, 12),
      writers: writers.slice(0, 12),
      seasons,
    };

    setCached(`full:${itemKey}`, normalized, 1000 * 60 * 60);
    return normalized;
  } catch (error) {
    console.error(`Failed to load TMDB details for ${mediaType}/${tmdbId}:`, error);
    throw error;
  }
}

async function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health route
  app.get('/api/health', (_req, res) => {
    const { token, apiKey } = getTmdbAuth();
    res.json({
      ok: true,
      tmdbConfigured: Boolean(token || apiKey),
    });
  });

  // Direct streaming watch links (JustWatch BR matched by exact TMDB ID)
  app.get('/api/tmdb/watch-links/:mediaType/:tmdbId', async (req, res) => {
    try {
      const mediaType = req.params.mediaType === 'tv' ? 'tv' : 'movie';
      const tmdbId = Number(req.params.tmdbId);
      if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
        return res.status(400).json({ links: {} });
      }
      const title = String(req.query.title || '').trim().slice(0, 160);
      const originalTitle = String(req.query.originalTitle || '').trim().slice(0, 160);
      const links = await fetchDirectWatchLinks(tmdbId, mediaType, [title, originalTitle]);
      return res.json({ links });
    } catch {
      return res.json({ links: {} });
    }
  });

  // TMDB Genres + BR Watch Providers catalog
  app.get('/api/tmdb/config', async (_req, res) => {
    try {
      const cached = getCached<unknown>('tmdb:config:br');
      if (cached) {
        return res.json(cached);
      }

      const [movieGenres, tvGenres, movieProviders, tvProviders] = await Promise.all([
        tmdbFetch<{ genres: TmdbGenreRaw[] }>('/genre/movie/list', { language: 'pt-BR' }),
        tmdbFetch<{ genres: TmdbGenreRaw[] }>('/genre/tv/list', { language: 'pt-BR' }),
        tmdbFetch<{ results: TmdbProviderRaw[] }>('/watch/providers/movie', {
          language: 'pt-BR',
          watch_region: 'BR',
        }),
        tmdbFetch<{ results: TmdbProviderRaw[] }>('/watch/providers/tv', {
          language: 'pt-BR',
          watch_region: 'BR',
        }),
      ]);

      const genreMap = new Map<number, string>();
      for (const g of [...(movieGenres.genres || []), ...(tvGenres.genres || [])]) {
        if (!genreMap.has(g.id)) genreMap.set(g.id, g.name);
      }
      const genres = Array.from(genreMap.entries())
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      // Popular BR streaming services prioritized first
      const priorityIds = new Set([8, 119, 337, 1899, 350, 307, 531, 283, 167, 11, 227, 484]);
      const providerMap = new Map<number, NormalizedProvider & { priority: number }>();
      for (const p of [...(movieProviders.results || []), ...(tvProviders.results || [])]) {
        const existing = providerMap.get(p.provider_id);
        const prio = p.display_priority ?? 999;
        if (!existing || prio < existing.priority) {
          providerMap.set(p.provider_id, {
            id: p.provider_id,
            name: p.provider_name,
            logoPath: p.logo_path || '',
            priority: priorityIds.has(p.provider_id) ? prio - 1000 : prio,
          });
        }
      }

      const providers = Array.from(providerMap.values())
        .sort((a, b) => a.priority - b.priority)
        .slice(0, 28)
        .map(({ id, name, logoPath }) => ({ id, name, logoPath }));

      const payload = {
        genres,
        movieGenres: movieGenres.genres || [],
        tvGenres: tvGenres.genres || [],
        providers,
      };
      setCached('tmdb:config:br', payload, 1000 * 60 * 60 * 6);
      return res.json(payload);
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'TMDB_NOT_CONFIGURED',
          message: 'Configure TMDB_READ_TOKEN nas variáveis de ambiente do servidor para carregar filmes e séries.',
        });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Discover / Search / Filter Movies & Series
  app.get('/api/tmdb/discover', async (req, res) => {
    try {
      const mediaTypeParam = String(req.query.mediaType || 'all');
      const mediaType: 'all' | 'movie' | 'tv' =
        mediaTypeParam === 'movie' || mediaTypeParam === 'tv' ? mediaTypeParam : 'all';
      const query = String(req.query.query || '').trim().slice(0, 120);
      const genres = String(req.query.genres || '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      const providers = String(req.query.providers || '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      const minRating = Math.max(0, Math.min(10, Number(req.query.minRating || 0) || 0));
      const yearFrom = Number(req.query.yearFrom || 0) || 0;
      const yearTo = Number(req.query.yearTo || 0) || 0;
      const runtimeMin = Number(req.query.runtimeMin || 0) || 0;
      const runtimeMax = Number(req.query.runtimeMax || 0) || 0;
      const sortBy = String(req.query.sortBy || 'popularity.desc');
      const page = Math.max(1, Math.min(20, Number(req.query.page || 1) || 1));

      interface RawSearchItem {
        id: number;
        media_type?: 'movie' | 'tv' | 'person';
      }

      const targets: Array<{ id: number; mediaType: 'movie' | 'tv' }> = [];
      let totalPages = 1;

      if (query) {
        const searchEndpoint =
          mediaType === 'movie'
            ? '/search/movie'
            : mediaType === 'tv'
            ? '/search/tv'
            : '/search/multi';
        const searchRes = await tmdbFetch<{ results: RawSearchItem[]; total_pages: number }>(
          searchEndpoint,
          {
            query,
            language: 'pt-BR',
            include_adult: 'false',
            page,
          }
        );
        totalPages = Math.min(20, searchRes.total_pages || 1);
        for (const row of searchRes.results || []) {
          const mt = mediaType === 'all' ? row.media_type : mediaType;
          if (mt === 'movie' || mt === 'tv') {
            targets.push({ id: row.id, mediaType: mt });
          }
        }
      } else {
        const discoverTypes: Array<'movie' | 'tv'> =
          mediaType === 'all' ? ['movie', 'tv'] : [mediaType];

        const discoverResults = await Promise.all(
          discoverTypes.map(async (mt) => {
            const params: Record<string, string | number | undefined> = {
              language: 'pt-BR',
              watch_region: 'BR',
              sort_by:
                sortBy === 'primary_release_date.desc'
                  ? mt === 'movie'
                    ? 'primary_release_date.desc'
                    : 'first_air_date.desc'
                  : sortBy === 'vote_average.desc'
                  ? 'vote_average.desc'
                  : 'popularity.desc',
              page,
              'vote_count.gte': sortBy === 'vote_average.desc' ? 150 : 20,
              'vote_average.gte': minRating > 0 ? minRating : undefined,
              with_genres: genres.length > 0 ? genres.join('|') : undefined,
              with_watch_providers: providers.length > 0 ? providers.join('|') : undefined,
              with_watch_monetization_types: providers.length > 0 ? 'flatrate|free|ads' : undefined,
              'with_runtime.gte': runtimeMin > 0 ? runtimeMin : undefined,
              'with_runtime.lte': runtimeMax > 0 ? runtimeMax : undefined,
            };

            if (yearFrom > 1900) {
              params[mt === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte'] = `${yearFrom}-01-01`;
            }
            if (yearTo > 1900) {
              params[mt === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte'] = `${yearTo}-12-31`;
            }

            const data = await tmdbFetch<{ results: RawSearchItem[]; total_pages: number }>(
              `/discover/${mt}`,
              params
            );
            return { mt, data };
          })
        );

        totalPages = Math.min(
          20,
          Math.max(...discoverResults.map((r) => r.data.total_pages || 1))
        );

        if (discoverResults.length === 2) {
          const movies = discoverResults[0].data.results || [];
          const tvs = discoverResults[1].data.results || [];
          const maxLen = Math.max(movies.length, tvs.length);
          for (let i = 0; i < maxLen && targets.length < 16; i++) {
            if (movies[i]) targets.push({ id: movies[i].id, mediaType: 'movie' });
            if (tvs[i] && targets.length < 16) targets.push({ id: tvs[i].id, mediaType: 'tv' });
          }
        } else {
          for (const row of (discoverResults[0]?.data.results || []).slice(0, 16)) {
            targets.push({ id: row.id, mediaType: discoverResults[0].mt });
          }
        }
      }

      const enrichedRaw = await Promise.all(
        targets.slice(0, 16).map((t) => enrichMediaItem(t.id, t.mediaType))
      );

      let items = enrichedRaw.filter((x): x is NormalizedMedia => x !== null);

      // Apply full client-consistent filtering (crucial for text search & exact runtime/provider checks)
      if (query) {
        items = items.filter((item) => {
          if (minRating > 0 && item.voteAverage < minRating) return false;
          if (genres.length > 0 && !genres.some((g) => item.genreIds.includes(g))) return false;
          if (providers.length > 0 && !providers.some((p) => item.providerIds.includes(p))) return false;
          if (yearFrom > 1900 || yearTo > 1900) {
            const yr = Number((item.releaseDate || '').slice(0, 4)) || 0;
            if (yearFrom > 1900 && yr < yearFrom) return false;
            if (yearTo > 1900 && yr > yearTo) return false;
          }
          if (runtimeMin > 0 && item.runtime > 0 && item.runtime < runtimeMin) return false;
          if (runtimeMax > 0 && item.runtime > 0 && item.runtime > runtimeMax) return false;
          return true;
        });
      }

      if (sortBy === 'vote_average.desc') {
        items.sort((a, b) => b.voteAverage - a.voteAverage);
      } else if (sortBy === 'primary_release_date.desc') {
        items.sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
      }

      return res.json({
        results: items,
        page,
        totalPages,
      });
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'TMDB_NOT_CONFIGURED',
          message: 'Configure TMDB_READ_TOKEN nas variáveis de ambiente do servidor para carregar filmes e séries.',
        });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Single item full details (credits + cast photos + crew + seasons)
  app.get('/api/tmdb/details/:mediaType/:id', async (req, res) => {
    try {
      const mediaType = req.params.mediaType === 'tv' ? 'tv' : req.params.mediaType === 'movie' ? 'movie' : null;
      const tmdbId = Number(req.params.id);
      if (!mediaType || !Number.isInteger(tmdbId) || tmdbId <= 0) {
        return res.status(400).json({ error: 'INVALID_PARAMS' });
      }
      const item = await fetchFullMediaDetails(tmdbId, mediaType);
      return res.json(item);
    } catch (err) {
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // TV Season episodes
  app.get('/api/tmdb/tv/:id/season/:seasonNumber', async (req, res) => {
    try {
      const tmdbId = Number(req.params.id);
      const seasonNumber = Number(req.params.seasonNumber);
      if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !Number.isInteger(seasonNumber) || seasonNumber < 0) {
        return res.status(400).json({ error: 'INVALID_PARAMS' });
      }
      const cacheKey = `season:${tmdbId}:${seasonNumber}`;
      const cached = getCached<NormalizedSeasonDetail>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const raw = await tmdbFetch<{
        season_number: number;
        name?: string;
        overview?: string;
        air_date?: string | null;
        poster_path?: string | null;
        episodes?: TmdbEpisodeRaw[];
      }>(`/tv/${tmdbId}/season/${seasonNumber}`, {
        language: 'pt-BR',
      });

      const payload: NormalizedSeasonDetail = {
        seasonNumber: raw.season_number ?? seasonNumber,
        name: raw.name || (seasonNumber === 0 ? 'Especiais' : `Temporada ${seasonNumber}`),
        overview: raw.overview || '',
        airDate: raw.air_date || '',
        posterPath: raw.poster_path || '',
        episodes: (raw.episodes || []).map((ep) => ({
          id: ep.id,
          episodeNumber: ep.episode_number,
          name: ep.name || `Episódio ${ep.episode_number}`,
          overview: ep.overview || '',
          stillPath: ep.still_path || '',
          airDate: ep.air_date || '',
          runtime: ep.runtime || 0,
          voteAverage: Number((ep.vote_average || 0).toFixed(1)),
        })),
      };

      setCached(cacheKey, payload, 1000 * 60 * 60);
      return res.json(payload);
    } catch (err) {
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // TV Episode specific credits (regular cast + guest stars + episode directors/writers)
  app.get('/api/tmdb/tv/:id/season/:seasonNumber/episode/:episodeNumber/credits', async (req, res) => {
    try {
      const tmdbId = Number(req.params.id);
      const seasonNumber = Number(req.params.seasonNumber);
      const episodeNumber = Number(req.params.episodeNumber);
      if (
        !Number.isInteger(tmdbId) ||
        tmdbId <= 0 ||
        !Number.isInteger(seasonNumber) ||
        seasonNumber < 0 ||
        !Number.isInteger(episodeNumber) ||
        episodeNumber < 0
      ) {
        return res.status(400).json({ error: 'INVALID_PARAMS' });
      }

      const cacheKey = `epcredits:${tmdbId}:${seasonNumber}:${episodeNumber}`;
      const cached = getCached<{
        seasonNumber: number;
        episodeNumber: number;
        cast: Array<PersonCredit & { isGuest?: boolean }>;
        directors: PersonCredit[];
        writers: PersonCredit[];
      }>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const raw = await tmdbFetch<{
        cast?: TmdbCastRaw[];
        guest_stars?: TmdbCastRaw[];
        crew?: TmdbCrewRaw[];
      }>(`/tv/${tmdbId}/season/${seasonNumber}/episode/${episodeNumber}/credits`, {
        language: 'pt-BR',
      });

      const seenCast = new Set<number>();
      const cast: Array<PersonCredit & { isGuest?: boolean }> = [];

      const pushCast = (list: TmdbCastRaw[] | undefined, isGuest: boolean) => {
        const sorted = (list || [])
          .slice()
          .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
        for (const p of sorted) {
          if (!p?.id || !p.name || seenCast.has(p.id)) continue;
          seenCast.add(p.id);
          cast.push({
            id: p.id,
            name: p.name,
            role: p.character || (isGuest ? 'Participação especial' : 'Elenco'),
            profilePath: p.profile_path || '',
            ...(isGuest ? { isGuest: true } : {}),
          });
        }
      };

      pushCast(raw.cast, false);
      pushCast(raw.guest_stars, true);

      const directors: PersonCredit[] = [];
      const writers: PersonCredit[] = [];
      const seenDirectors = new Set<number>();
      const seenWriters = new Set<number>();
      const writerJobs = new Set(['writer', 'screenplay', 'teleplay', 'story', 'original story']);

      for (const p of raw.crew || []) {
        const job = (p.job || '').toLowerCase();
        if (job === 'director' && !seenDirectors.has(p.id)) {
          seenDirectors.add(p.id);
          directors.push({
            id: p.id,
            name: p.name,
            role: 'Diretor(a)',
            profilePath: p.profile_path || '',
          });
        }
        if (writerJobs.has(job) && !seenWriters.has(p.id)) {
          seenWriters.add(p.id);
          writers.push({
            id: p.id,
            name: p.name,
            role: job === 'teleplay' || job === 'screenplay' ? 'Roteiro' : 'Escritor(a)',
            profilePath: p.profile_path || '',
          });
        }
      }

      const payload = {
        seasonNumber,
        episodeNumber,
        cast: cast.slice(0, 40),
        directors: directors.slice(0, 8),
        writers: writers.slice(0, 8),
      };

      setCached(cacheKey, payload, 1000 * 60 * 60);
      return res.json(payload);
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'TMDB_NOT_CONFIGURED' });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Batch title resolver for TV Time CSV imports (max 25 items per request)
  app.post('/api/tmdb/resolve-batch', async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : null;
      if (!rawItems) {
        return res.status(400).json({ error: 'INVALID_BODY', message: 'Envie uma lista de itens válida.' });
      }

      interface ResolveInput {
        key: string;
        title: string;
        mediaType: 'movie' | 'tv';
        year?: string;
      }

      const items: ResolveInput[] = rawItems
        .slice(0, 25)
        .map((entry: unknown) => {
          const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
          const mediaType: 'movie' | 'tv' = obj.mediaType === 'tv' ? 'tv' : 'movie';
          const title = String(obj.title || '').trim().slice(0, 180);
          const rawYear = String(obj.year || '').trim();
          const year = /^(19|20)\d{2}$/.test(rawYear) ? rawYear : undefined;
          const key = String(obj.key || `${mediaType}:${title}:${year || ''}`).slice(0, 200);
          return { key, title, mediaType, year };
        })
        .filter((it: ResolveInput) => it.title.length > 0);

      const resolveOne = async (it: ResolveInput): Promise<{
        key: string;
        title: string;
        mediaType: 'movie' | 'tv';
        match: NormalizedMedia | null;
      }> => {
        const cacheKey = `resolve:${it.mediaType}:${it.title.toLowerCase()}:${it.year || ''}`;
        const cachedHit = getCached<NormalizedMedia | { miss: true }>(cacheKey);
        if (cachedHit) {
          return {
            key: it.key,
            title: it.title,
            mediaType: it.mediaType,
            match: 'miss' in cachedHit ? null : cachedHit,
          };
        }

        const endpoint = it.mediaType === 'tv' ? '/search/tv' : '/search/movie';
        const yearParamKey = it.mediaType === 'tv' ? 'first_air_date_year' : 'year';

        const trySearch = async (language: string, includeYear: boolean) => {
          const params: Record<string, string | number | undefined> = {
            query: it.title,
            language,
            include_adult: 'false',
            page: 1,
          };
          if (includeYear && it.year) {
            params[yearParamKey] = it.year;
          }
          const data = await tmdbFetch<{ results?: Array<{ id: number }> }>(endpoint, params);
          return data.results?.[0]?.id || null;
        };

        try {
          let foundId: number | null = await trySearch('en-US', Boolean(it.year));
          if (!foundId && it.year) {
            foundId = await trySearch('en-US', false);
          }
          if (!foundId) {
            foundId = await trySearch('pt-BR', Boolean(it.year));
          }
          if (!foundId && it.year) {
            foundId = await trySearch('pt-BR', false);
          }

          if (!foundId) {
            setCached(cacheKey, { miss: true }, 1000 * 60 * 15);
            return { key: it.key, title: it.title, mediaType: it.mediaType, match: null };
          }

          const enriched = await enrichMediaItem(foundId, it.mediaType);
          if (enriched) {
            setCached(cacheKey, enriched, 1000 * 60 * 60 * 2);
          } else {
            setCached(cacheKey, { miss: true }, 1000 * 60 * 15);
          }
          return { key: it.key, title: it.title, mediaType: it.mediaType, match: enriched };
        } catch (err) {
          const code = (err as Error & { code?: string }).code;
          if (code === 'TMDB_NOT_CONFIGURED') throw err;
          return { key: it.key, title: it.title, mediaType: it.mediaType, match: null };
        }
      };

      const results: Array<{
        key: string;
        title: string;
        mediaType: 'movie' | 'tv';
        match: NormalizedMedia | null;
      }> = new Array(items.length);

      const CONCURRENCY = 4;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
        while (cursor < items.length) {
          const idx = cursor++;
          results[idx] = await resolveOne(items[idx]);
        }
      });
      await Promise.all(workers);

      return res.json({ results });
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'TMDB_NOT_CONFIGURED',
          message: 'Configure TMDB_READ_TOKEN nas variáveis de ambiente do servidor para importar seu histórico.',
        });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Person (Actor / Director / Writer) profile and full combined filmography
  app.get('/api/tmdb/person/:id', async (req, res) => {
    try {
      const personId = Number(req.params.id);
      if (!Number.isInteger(personId) || personId <= 0) {
        return res.status(400).json({ error: 'INVALID_PARAMS' });
      }

      const cacheKey = `person:${personId}`;
      const cached = getCached<unknown>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      interface TmdbPersonCreditRaw {
        id: number;
        media_type?: 'movie' | 'tv' | 'person';
        title?: string;
        name?: string;
        overview?: string;
        poster_path?: string | null;
        backdrop_path?: string | null;
        vote_average?: number;
        release_date?: string;
        first_air_date?: string;
        genre_ids?: number[];
        popularity?: number;
        character?: string;
        job?: string;
      }

      const raw = await tmdbFetch<{
        id: number;
        name?: string;
        biography?: string;
        birthday?: string | null;
        deathday?: string | null;
        place_of_birth?: string | null;
        known_for_department?: string;
        profile_path?: string | null;
        combined_credits?: {
          cast?: TmdbPersonCreditRaw[];
          crew?: TmdbPersonCreditRaw[];
        };
      }>(`/person/${personId}`, {
        language: 'pt-BR',
        append_to_response: 'combined_credits',
      });

      let biography = (raw.biography || '').trim();
      if (!biography) {
        try {
          const enRaw = await tmdbFetch<{ biography?: string }>(`/person/${personId}`, {
            language: 'en-US',
          });
          biography = (enRaw.biography || '').trim();
        } catch {
          // ignore bio fallback errors
        }
      }

      const byKey = new Map<
        string,
        NormalizedMedia & { role: string; department: 'cast' | 'crew'; popularity: number; roles: string[] }
      >();

      const addCredit = (c: TmdbPersonCreditRaw, department: 'cast' | 'crew') => {
        if (!c?.id || (c.media_type !== 'movie' && c.media_type !== 'tv')) return;
        const itemKey = `${c.media_type}_${c.id}`;
        const rawRole = department === 'cast' ? (c.character || '').trim() : (c.job || '').trim();
        const roleLabel =
          rawRole || (department === 'cast' ? 'Elenco' : 'Equipe');

        const existing = byKey.get(itemKey);
        if (existing) {
          if (rawRole && !existing.roles.includes(rawRole) && existing.roles.length < 3) {
            existing.roles.push(rawRole);
            existing.role = existing.roles.join(' · ');
          }
          if (department === 'cast') existing.department = 'cast';
          if ((c.popularity || 0) > existing.popularity) existing.popularity = c.popularity || 0;
          return;
        }

        byKey.set(itemKey, {
          itemKey,
          tmdbId: c.id,
          mediaType: c.media_type,
          title: c.title || c.name || 'Sem título',
          overview: c.overview || '',
          posterPath: c.poster_path || '',
          backdropPath: c.backdrop_path || '',
          voteAverage: Number((c.vote_average || 0).toFixed(1)),
          releaseDate: c.release_date || c.first_air_date || '',
          runtime: 0,
          numberOfSeasons: 0,
          genreIds: c.genre_ids || [],
          genres: [],
          providerIds: [],
          providerNames: [],
          providers: [],
          popularity: c.popularity || 0,
          role: roleLabel,
          department,
          roles: rawRole ? [rawRole] : [],
        });
      };

      for (const c of raw.combined_credits?.cast || []) addCredit(c, 'cast');
      for (const c of raw.combined_credits?.crew || []) {
        const job = (c.job || '').toLowerCase();
        if (
          job === 'director' ||
          job === 'writer' ||
          job === 'screenplay' ||
          job === 'creator' ||
          job === 'producer' ||
          job === 'executive producer'
        ) {
          addCredit(c, 'crew');
        }
      }

      const credits = Array.from(byKey.values())
        .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
        .slice(0, 80)
        .map(({ roles: _r, ...rest }) => rest);

      const deptMap: Record<string, string> = {
        Acting: 'Atuação',
        Directing: 'Direção',
        Writing: 'Roteiro',
        Production: 'Produção',
        Sound: 'Som',
        Camera: 'Fotografia',
      };

      const payload = {
        id: raw.id,
        name: raw.name || 'Artista',
        biography,
        birthday: raw.birthday || '',
        deathday: raw.deathday || '',
        placeOfBirth: raw.place_of_birth || '',
        knownForDepartment:
          deptMap[raw.known_for_department || ''] || raw.known_for_department || 'Cinema & TV',
        profilePath: raw.profile_path || '',
        credits,
      };

      setCached(cacheKey, payload, 1000 * 60 * 60);
      return res.json(payload);
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'TMDB_NOT_CONFIGURED' });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Personalized suggestions engine based on user's watched history
  app.post('/api/tmdb/suggestions', async (req, res) => {
    try {
      interface WatchedSeedInput {
        tmdbId: number;
        mediaType: 'movie' | 'tv';
        title: string;
        userRating: number;
        voteAverage: number;
        runtime: number;
        genreIds: number[];
        genres: string[];
      }

      const rawSeeds = Array.isArray(req.body?.seeds) ? req.body.seeds : [];
      const excludeKeys = new Set<string>(
        Array.isArray(req.body?.excludeKeys)
          ? req.body.excludeKeys.map((k: unknown) => String(k || ''))
          : []
      );
      const mediaTypeFilter: 'all' | 'movie' | 'tv' =
        req.body?.mediaTypeFilter === 'movie' || req.body?.mediaTypeFilter === 'tv'
          ? req.body.mediaTypeFilter
          : 'all';
      const streamingIds: number[] = Array.isArray(req.body?.streamingIds)
        ? req.body.streamingIds
            .map((n: unknown) => Math.trunc(Number(n)))
            .filter((n: number) => Number.isInteger(n) && n > 0)
            .slice(0, 25)
        : [];
      const onlyMyStreamings = Boolean(req.body?.onlyMyStreamings) && streamingIds.length > 0;

      const watched: WatchedSeedInput[] = rawSeeds
        .map((s: unknown) => {
          const obj = s && typeof s === 'object' ? (s as Record<string, unknown>) : {};
          const tmdbId = Math.trunc(Number(obj.tmdbId) || 0);
          const mediaType: 'movie' | 'tv' = obj.mediaType === 'tv' ? 'tv' : 'movie';
          return {
            tmdbId,
            mediaType,
            title: String(obj.title || '').slice(0, 160),
            userRating: Math.max(0, Math.min(10, Number(obj.userRating) || 0)),
            voteAverage: Math.max(0, Math.min(10, Number(obj.voteAverage) || 0)),
            runtime: Math.max(0, Math.min(600, Math.trunc(Number(obj.runtime) || 0))),
            genreIds: Array.isArray(obj.genreIds)
              ? obj.genreIds
                  .map((g) => Math.trunc(Number(g)))
                  .filter((g) => Number.isInteger(g) && g > 0)
              : [],
            genres: Array.isArray(obj.genres)
              ? obj.genres.map((g) => String(g || '').trim()).filter(Boolean)
              : [],
          };
        })
        .filter(
          (s: WatchedSeedInput) =>
            s.tmdbId > 0 &&
            (mediaTypeFilter === 'all' || s.mediaType === mediaTypeFilter)
        );

      // Build user taste profile from watched history
      const genreWeightMap = new Map<number, { id: number; name: string; count: number; weight: number }>();
      let movieRuntimeSum = 0;
      let movieRuntimeCount = 0;
      let tvRuntimeSum = 0;
      let tvRuntimeCount = 0;
      let ratingSum = 0;
      let ratingCount = 0;

      for (const item of watched) {
        const weight = item.userRating > 0 ? 1 + item.userRating / 5 : 1.5;
        item.genreIds.forEach((gid, idx) => {
          const name = item.genres[idx] || '';
          const prev = genreWeightMap.get(gid);
          genreWeightMap.set(gid, {
            id: gid,
            name: prev?.name || name,
            count: (prev?.count || 0) + 1,
            weight: (prev?.weight || 0) + weight,
          });
        });

        if (item.runtime > 0) {
          if (item.mediaType === 'movie') {
            movieRuntimeSum += item.runtime;
            movieRuntimeCount++;
          } else {
            tvRuntimeSum += item.runtime;
            tvRuntimeCount++;
          }
        }

        const effectiveRating = item.userRating > 0 ? item.userRating : item.voteAverage;
        if (effectiveRating > 0) {
          ratingSum += effectiveRating;
          ratingCount++;
        }
      }

      // Resolve missing genre names from config cache if needed
      const cfgCached = getCached<{ genres: TmdbGenreRaw[] }>('tmdb:config:br');
      const genreNameLookup = new Map<number, string>();
      for (const g of cfgCached?.genres || []) genreNameLookup.set(g.id, g.name);

      const topGenres = Array.from(genreWeightMap.values())
        .map((g) => ({
          id: g.id,
          name: g.name || genreNameLookup.get(g.id) || `Gênero ${g.id}`,
          count: g.count,
          weight: g.weight,
        }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 6);

      const avgMovieRuntime = movieRuntimeCount > 0 ? Math.round(movieRuntimeSum / movieRuntimeCount) : 110;
      const avgTvRuntime = tvRuntimeCount > 0 ? Math.round(tvRuntimeSum / tvRuntimeCount) : 45;
      const avgRuntime =
        movieRuntimeCount + tvRuntimeCount > 0
          ? Math.round((movieRuntimeSum + tvRuntimeSum) / (movieRuntimeCount + tvRuntimeCount))
          : 0;
      const avgRating = ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(1)) : 7.0;

      // Pick top 5 seed works (favor user-rated favorites, fallback to highest voteAverage)
      const rankedSeeds = watched
        .slice()
        .sort((a, b) => {
          const sa = a.userRating > 0 ? a.userRating * 1.5 : a.voteAverage;
          const sb = b.userRating > 0 ? b.userRating * 1.5 : b.voteAverage;
          return sb - sa;
        })
        .slice(0, 5);

      const candidateMap = new Map<
        string,
        {
          tmdbId: number;
          mediaType: 'movie' | 'tv';
          affinityCount: number;
          seedTitles: string[];
          matchedPeople: string[];
          fromDiscover: boolean;
        }
      >();

      const touchCandidate = (tmdbId: number, mediaType: 'movie' | 'tv') => {
        const key = `${mediaType}_${tmdbId}`;
        if (excludeKeys.has(key)) return null;
        if (mediaTypeFilter !== 'all' && mediaType !== mediaTypeFilter) return null;
        let entry = candidateMap.get(key);
        if (!entry) {
          entry = {
            tmdbId,
            mediaType,
            affinityCount: 0,
            seedTitles: [],
            matchedPeople: [],
            fromDiscover: false,
          };
          candidateMap.set(key, entry);
        }
        return entry;
      };

      // 1) TMDB recommendations & favorite people from top seeds
      const personCountMap = new Map<
        number,
        { id: number; name: string; profilePath: string; role: string; score: number }
      >();

      await Promise.all(
        rankedSeeds.map(async (seed, idx) => {
          try {
            const recRes = await tmdbFetch<{ results?: Array<{ id: number }> }>(
              `/${seed.mediaType}/${seed.tmdbId}/recommendations`,
              { language: 'pt-BR', page: 1 }
            );
            for (const row of (recRes.results || []).slice(0, 12)) {
              const entry = touchCandidate(row.id, seed.mediaType);
              if (entry) {
                entry.affinityCount++;
                if (seed.title && !entry.seedTitles.includes(seed.title)) {
                  entry.seedTitles.push(seed.title);
                }
              }
            }
          } catch {
            // ignore individual recommendation errors
          }

          if (idx < 3) {
            try {
              const credRes = await tmdbFetch<{
                cast?: TmdbCastRaw[];
                crew?: TmdbCrewRaw[];
              }>(`/${seed.mediaType}/${seed.tmdbId}/credits`, { language: 'pt-BR' });

              const topCast = (credRes.cast || []).slice(0, 5);
              for (const p of topCast) {
                if (!p?.id || !p.name) continue;
                const prev = personCountMap.get(p.id);
                personCountMap.set(p.id, {
                  id: p.id,
                  name: p.name,
                  profilePath: p.profile_path || prev?.profilePath || '',
                  role: 'Elenco',
                  score: (prev?.score || 0) + (seed.userRating > 0 ? 1 + seed.userRating / 10 : 1.2),
                });
              }

              const dirs = (credRes.crew || []).filter((p) => (p.job || '').toLowerCase() === 'director').slice(0, 2);
              for (const p of dirs) {
                if (!p?.id || !p.name) continue;
                const prev = personCountMap.get(p.id);
                personCountMap.set(p.id, {
                  id: p.id,
                  name: p.name,
                  profilePath: p.profile_path || prev?.profilePath || '',
                  role: 'Direção',
                  score: (prev?.score || 0) + 1.6,
                });
              }
            } catch {
              // ignore credits lookup failures
            }
          }
        })
      );

      const favoritePeople = Array.from(personCountMap.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);

      // 2) Cast / Director overlap discovery via top favorite people's combined credits
      await Promise.all(
        favoritePeople.map(async (person) => {
          try {
            const pCreds = await tmdbFetch<{
              cast?: Array<{ id: number; media_type?: string; popularity?: number; vote_count?: number }>;
              crew?: Array<{ id: number; media_type?: string; job?: string; popularity?: number; vote_count?: number }>;
            }>(`/person/${person.id}/combined_credits`, { language: 'pt-BR' });

            const works = [
              ...(pCreds.cast || []),
              ...(pCreds.crew || []).filter((w) => (w.job || '').toLowerCase() === 'director'),
            ]
              .filter(
                (w) =>
                  (w.media_type === 'movie' || w.media_type === 'tv') &&
                  (w.vote_count ?? 0) >= 80
              )
              .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
              .slice(0, 10);

            for (const w of works) {
              const mt = w.media_type === 'tv' ? 'tv' : 'movie';
              const entry = touchCandidate(w.id, mt);
              if (entry && !entry.matchedPeople.includes(person.name)) {
                entry.matchedPeople.push(person.name);
              }
            }
          } catch {
            // ignore person credits failure
          }
        })
      );

      // 3) Discover fallback matching top genres & streaming availability
      const topGenreIds = topGenres.slice(0, 3).map((g) => g.id);
      const discoverTypes: Array<'movie' | 'tv'> =
        mediaTypeFilter === 'all' ? ['movie', 'tv'] : [mediaTypeFilter];

      await Promise.all(
        discoverTypes.map(async (mt) => {
          try {
            const disc = await tmdbFetch<{ results?: Array<{ id: number }> }>(`/discover/${mt}`, {
              language: 'pt-BR',
              watch_region: 'BR',
              sort_by: 'popularity.desc',
              'vote_count.gte': 120,
              'vote_average.gte': Math.max(6.0, Math.min(8.0, avgRating - 0.8)),
              with_genres: topGenreIds.length > 0 ? topGenreIds.join('|') : undefined,
              with_watch_providers: onlyMyStreamings ? streamingIds.join('|') : undefined,
              with_watch_monetization_types: onlyMyStreamings ? 'flatrate|free|ads' : undefined,
            });
            for (const row of (disc.results || []).slice(0, 10)) {
              const entry = touchCandidate(row.id, mt);
              if (entry) entry.fromDiscover = true;
            }
          } catch {
            // ignore discover fallback error
          }
        })
      );

      // Pre-rank raw candidates to enrich the top 28
      const rankedCandidates = Array.from(candidateMap.values())
        .sort((a, b) => {
          const sa = a.affinityCount * 3 + a.matchedPeople.length * 4 + (a.fromDiscover ? 1 : 0);
          const sb = b.affinityCount * 3 + b.matchedPeople.length * 4 + (b.fromDiscover ? 1 : 0);
          return sb - sa;
        })
        .slice(0, 28);

      const enrichedList = await Promise.all(
        rankedCandidates.map(async (c) => {
          const item = await enrichMediaItem(c.tmdbId, c.mediaType);
          if (!item) return null;
          if (onlyMyStreamings && !streamingIds.some((pid) => item.providerIds.includes(pid))) {
            return null;
          }
          return { meta: c, item };
        })
      );

      const topGenreIdSet = new Set(topGenres.map((g) => g.id));
      const scored = enrichedList
        .filter((x): x is { meta: (typeof rankedCandidates)[number]; item: NormalizedMedia } => x !== null)
        .map(({ meta, item }) => {
          // Genre match (0..30)
          const matchedGenres = item.genreIds
            .map((gid, idx) => ({ gid, name: item.genres[idx] || genreNameLookup.get(gid) || '' }))
            .filter((g) => topGenreIdSet.has(g.gid));
          const genreScore =
            topGenres.length > 0 && item.genreIds.length > 0
              ? Math.min(30, Math.round((matchedGenres.length / Math.min(2, item.genreIds.length)) * 30))
              : 12;

          // Cast / Director match (0..25)
          const castScore = Math.min(25, meta.matchedPeople.length * 16);

          // Runtime match (0..15)
          const targetRt = item.mediaType === 'tv' ? avgTvRuntime : avgMovieRuntime;
          let runtimeScore = 8;
          if (item.runtime > 0 && targetRt > 0) {
            const diff = Math.abs(item.runtime - targetRt);
            runtimeScore = diff <= 15 ? 15 : Math.max(2, Math.round(15 - (diff - 15) / 8));
          }

          // Rating match (0..15)
          const ratingScore =
            item.voteAverage > 0
              ? Math.min(15, Math.max(3, Math.round((item.voteAverage / 10) * 15)))
              : 6;

          // TMDB Affinity from user's favorite seeds (0..15)
          const affinityScore = Math.min(15, meta.affinityCount * 8);

          const matchScore = Math.min(
            99,
            Math.max(40, genreScore + castScore + runtimeScore + ratingScore + affinityScore)
          );

          const reasons: string[] = [];
          if (meta.matchedPeople.length > 0) {
            reasons.push(`Com ${meta.matchedPeople.slice(0, 2).join(', ')}`);
          }
          if (meta.seedTitles.length > 0) {
            reasons.push(`Porque você viu ${meta.seedTitles[0]}`);
          }
          if (matchedGenres.length > 0) {
            reasons.push(
              `Gênero: ${matchedGenres
                .map((g) => g.name)
                .filter(Boolean)
                .slice(0, 2)
                .join(', ')}`
            );
          }
          if (item.runtime > 0 && runtimeScore >= 12) {
            reasons.push(
              item.mediaType === 'tv'
                ? `Episódios de ~${item.runtime}min`
                : `Duração parecida (${item.runtime}min)`
            );
          }
          if (item.voteAverage >= 7.5) {
            reasons.push(`Nota ${item.voteAverage.toFixed(1)}`);
          }

          return {
            ...item,
            matchScore,
            reasons: reasons.slice(0, 3),
            breakdown: {
              genre: genreScore,
              cast: castScore,
              runtime: runtimeScore,
              rating: ratingScore,
              affinity: affinityScore,
            },
          };
        })
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 18);

      return res.json({
        results: scored,
        profileSummary: {
          watchedCount: watched.length,
          topGenres: topGenres.slice(0, 4).map(({ id, name, count }) => ({ id, name, count })),
          avgRuntime,
          avgRating,
          favoritePeople: favoritePeople.map(({ id, name, profilePath, role }) => ({
            id,
            name,
            profilePath,
            role,
          })),
          seedTitles: rankedSeeds.map((s) => s.title).filter(Boolean).slice(0, 3),
        },
      });
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      if (code === 'TMDB_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'TMDB_NOT_CONFIGURED',
          message: 'Configure TMDB_READ_TOKEN nas variáveis de ambiente do servidor.',
        });
      }
      return res.status(500).json({ error: 'TMDB_ERROR', message: String(err) });
    }
  });

  // Optional GIF search proxy (uses GIPHY_API_KEY or TENOR_API_KEY if configured)
  app.get('/api/gifs/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 80);
      const giphyKey = process.env.GIPHY_API_KEY?.trim() || '';
      const tenorKey = process.env.TENOR_API_KEY?.trim() || '';

      if (!giphyKey && !tenorKey) {
        return res.json({ configured: false, results: [] });
      }

      if (giphyKey) {
        const endpoint = q
          ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(q)}&limit=12&rating=pg-13&lang=pt`
          : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=12&rating=pg-13`;
        const resp = await fetch(endpoint);
        if (!resp.ok) {
          return res.status(502).json({ configured: true, results: [] });
        }
        const data = (await resp.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: {
              fixed_width?: { url?: string };
              fixed_width_small?: { url?: string };
            };
          }>;
        };
        const results = (data.data || [])
          .map((g) => ({
            id: g.id,
            title: g.title || 'GIF',
            previewUrl: g.images?.fixed_width_small?.url || g.images?.fixed_width?.url || '',
            url: g.images?.fixed_width?.url || '',
          }))
          .filter((g) => Boolean(g.url));
        return res.json({ configured: true, results });
      }

      const tenorEndpoint = q
        ? `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorKey)}&q=${encodeURIComponent(q)}&limit=12&media_filter=gif,tinygif`
        : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=12&media_filter=gif,tinygif`;
      const resp = await fetch(tenorEndpoint);
      if (!resp.ok) {
        return res.status(502).json({ configured: true, results: [] });
      }
      const data = (await resp.json()) as {
        results?: Array<{
          id: string;
          content_description?: string;
          media_formats?: {
            gif?: { url?: string };
            tinygif?: { url?: string };
          };
        }>;
      };
      const results = (data.results || [])
        .map((g) => ({
          id: g.id,
          title: g.content_description || 'GIF',
          previewUrl: g.media_formats?.tinygif?.url || g.media_formats?.gif?.url || '',
          url: g.media_formats?.tinygif?.url || g.media_formats?.gif?.url || '',
        }))
        .filter((g) => Boolean(g.url));
      return res.json({ configured: true, results });
    } catch {
      return res.status(500).json({ configured: false, results: [] });
    }
  });

  return app;
}

export const appPromise = createApiApp();

async function startServer() {
  const app = await appPromise;
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback for SPA routes in dev
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CineMatch server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VERCEL !== '1') {
  startServer();
}
