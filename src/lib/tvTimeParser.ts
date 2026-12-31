import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_LIST_ID } from './userActions';
import type { MediaItem, MediaType, UserMediaItem } from '../types';

export interface ParsedTvTimeEntry {
  key: string;
  title: string;
  mediaType: MediaType;
  year?: string;
  watched: boolean;
  wantToWatch: boolean;
  watchedEpisodesCount: number;
  watchedEpisodes?: Record<string, number[]>;
  runtimeMinutes?: number;
  sources: string[];
}

export interface ParsedTvTimeSummary {
  filesProcessed: string[];
  detectedFormats: string[];
  entries: ParsedTvTimeEntry[];
  watchedMoviesCount: number;
  watchedSeriesCount: number;
  totalEpisodesCount: number;
  wantToWatchMoviesCount: number;
  skippedFollowOnlyMovies: number;
}

/**
 * Full RFC 4180 CSV parser that handles quoted fields, escaped quotes (""),
 * embedded commas, and UTF-8 titles (including CJK / accented names).
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function splitTitleAndYear(rawTitle: string, releaseDate?: string): { title: string; year?: string } {
  let title = rawTitle.trim();
  let year: string | undefined;

  // TV Time series names sometimes end with " (2021)"
  const parenMatch = title.match(/\s+\(((?:19|20)\d{2})\)$/);
  if (parenMatch) {
    year = parenMatch[1];
    title = title.slice(0, parenMatch.index).trim();
  }

  if (!year && releaseDate) {
    const dateYear = releaseDate.trim().match(/^((?:19|20)\d{2})/);
    if (dateYear) {
      year = dateYear[1];
    }
  }

  return { title, year };
}

function normalizeKey(mediaType: MediaType, title: string, year?: string): string {
  const norm = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, ' ')
    .trim();
  return `${mediaType}:${norm}:${year || ''}`;
}

function safePositiveInt(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Parses one or more TV Time export CSV files and merges them into deduplicated
 * movie and TV series entries ready for TMDB resolution.
 */
export function parseTvTimeCsvFiles(files: Array<{ name: string; content: string }>): ParsedTvTimeSummary {
  const map = new Map<string, ParsedTvTimeEntry>();
  const epSets = new Map<string, Set<string>>();
  const epMaps = new Map<string, Map<number, Set<number>>>();
  const explicitEpCounts = new Map<string, number>();
  const detectedFormats = new Set<string>();
  let skippedFollowOnlyMovies = 0;

  const ensureEntry = (
    mediaType: MediaType,
    rawTitle: string,
    releaseDate: string | undefined,
    sourceLabel: string
  ): ParsedTvTimeEntry | null => {
    const { title, year } = splitTitleAndYear(rawTitle, releaseDate);
    if (!title) return null;

    // Prefer merging with an existing entry with the same normalized title if one has a year and the other doesn't
    const exactKey = normalizeKey(mediaType, title, year);
    const yearlessKey = normalizeKey(mediaType, title, undefined);
    let targetKey = exactKey;
    if (!map.has(exactKey)) {
      if (year && map.has(yearlessKey)) {
        const existing = map.get(yearlessKey)!;
        existing.year = year;
        targetKey = yearlessKey;
      } else if (!year) {
        const matchWithYear = Array.from(map.entries()).find(
          ([k, v]) => v.mediaType === mediaType && normalizeKey(mediaType, v.title, undefined) === yearlessKey
        );
        if (matchWithYear) {
          targetKey = matchWithYear[0];
        }
      }
    }

    let entry = map.get(targetKey);
    if (!entry) {
      entry = {
        key: targetKey,
        title,
        mediaType,
        year,
        watched: false,
        wantToWatch: false,
        watchedEpisodesCount: 0,
        sources: [sourceLabel],
      };
      map.set(targetKey, entry);
    } else {
      if (!entry.year && year) entry.year = year;
      if (!entry.sources.includes(sourceLabel)) entry.sources.push(sourceLabel);
    }
    return entry;
  };

  const recordEpisode = (entryKey: string, seasonStr?: string, epStr?: string, fallbackId?: string) => {
    const s = safePositiveInt(seasonStr);
    const e = safePositiveInt(epStr);
    const id = s > 0 || e > 0 ? `s${s}e${e}` : (fallbackId || '').trim();
    if (!id) return;
    let set = epSets.get(entryKey);
    if (!set) {
      set = new Set<string>();
      epSets.set(entryKey, set);
    }
    set.add(id);
    if (s > 0 && e > 0) {
      let sMap = epMaps.get(entryKey);
      if (!sMap) {
        sMap = new Map<number, Set<number>>();
        epMaps.set(entryKey, sMap);
      }
      let epNums = sMap.get(s);
      if (!epNums) {
        epNums = new Set<number>();
        sMap.set(s, epNums);
      }
      epNums.add(e);
    }
  };

  const recordEpisodeCount = (entryKey: string, count: number) => {
    if (count <= 0) return;
    const prev = explicitEpCounts.get(entryKey) || 0;
    if (count > prev) {
      explicitEpCounts.set(entryKey, Math.min(10000, count));
    }
  };

  for (const file of files) {
    const rows = parseCsvRows(file.content);
    if (rows.length < 2) continue;

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const col = (name: string) => headers.indexOf(name);

    const isTrackingV1 = col('type-uuid-n') >= 0 && col('entity_type') >= 0 && col('type') >= 0;
    const isTrackingV2 = col('gsi') >= 0 && col('key') >= 0 && col('series_name') >= 0;
    const isUserTvShowData = col('tv_show_name') >= 0 && col('nb_episodes_seen') >= 0;
    const isRewatchedEp = col('tv_show_name') >= 0 && col('cpt') >= 0 && col('episode_season_number') >= 0;
    const isSeenEpSource = col('tv_show_name') >= 0 && col('source') >= 0 && col('episode_season_number') >= 0;

    if (isTrackingV1) {
      detectedFormats.add('tracking-prod-records (v1)');
      const iType = col('type');
      const iEntity = col('entity_type');
      const iMovieName = col('movie_name');
      const iSeriesName = col('series_name');
      const iReleaseDate = col('release_date');
      const iRuntime = col('runtime');
      const iWatchCount = col('watch_count');
      const iSeason = col('season_number');
      const iEp = col('episode_number');
      const iEpId = col('episode_id');

      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const rowType = (cols[iType] || '').trim().toLowerCase();
        const entityType = (cols[iEntity] || '').trim().toLowerCase();
        const movieName = (cols[iMovieName] || '').trim();
        const seriesName = (cols[iSeriesName] || '').trim();
        const releaseDate = cols[iReleaseDate] || '';
        const runtimeSec = safePositiveInt(cols[iRuntime]);
        const runtimeMin = runtimeSec > 0 ? Math.min(2000, Math.round(runtimeSec / 60)) : 0;

        if (entityType === 'movie' && movieName) {
          if (rowType === 'watch' || rowType === 'rewatch') {
            const entry = ensureEntry('movie', movieName, releaseDate, 'tracking-v1');
            if (entry) {
              entry.watched = true;
              if (runtimeMin > 0 && !entry.runtimeMinutes) entry.runtimeMinutes = runtimeMin;
            }
          } else if (rowType === 'towatch') {
            const entry = ensureEntry('movie', movieName, releaseDate, 'tracking-v1');
            if (entry) entry.wantToWatch = true;
          } else if (rowType === 'follow') {
            skippedFollowOnlyMovies++;
          }
        } else if (seriesName) {
          if (rowType === 'count-watch-episode-series') {
            const wc = safePositiveInt(cols[iWatchCount]);
            if (wc > 0) {
              const entry = ensureEntry('tv', seriesName, undefined, 'tracking-v1');
              if (entry) {
                entry.watched = true;
                recordEpisodeCount(entry.key, wc);
              }
            }
          } else if (
            rowType === 'watch' ||
            rowType === 'rewatch' ||
            rowType === 'last-episode-watched'
          ) {
            const entry = ensureEntry('tv', seriesName, undefined, 'tracking-v1');
            if (entry) {
              entry.watched = true;
              recordEpisode(entry.key, cols[iSeason], cols[iEp], cols[iEpId]);
            }
          }
        }
      }
      continue;
    }

    if (isTrackingV2) {
      detectedFormats.add('tracking-prod-records-v2');
      const iSeriesName = col('series_name');
      const iGsi = col('gsi');
      const iKey = col('key');
      const iSeason = col('season_number');
      const iEp = col('episode_number');
      const iEpId = col('episode_id');
      const iEpWatchCount = col('ep_watch_count');
      const iRuntime = col('runtime');

      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const seriesName = (cols[iSeriesName] || '').trim();
        if (!seriesName) continue;
        const gsi = (cols[iGsi] || '').trim().toLowerCase();
        const keyVal = (cols[iKey] || '').trim().toLowerCase();
        const epWatchCount = safePositiveInt(cols[iEpWatchCount]);
        const runtimeSec = safePositiveInt(cols[iRuntime]);
        const runtimeMin = runtimeSec > 0 ? Math.min(2000, Math.round(runtimeSec / 60)) : 0;

        const isWatchedEp =
          gsi.startsWith('watch-episode-') ||
          keyVal.startsWith('watch-episode-') ||
          keyVal.startsWith('rewatch-episode-');

        if (isWatchedEp) {
          const entry = ensureEntry('tv', seriesName, undefined, 'tracking-v2');
          if (entry) {
            entry.watched = true;
            recordEpisode(entry.key, cols[iSeason], cols[iEp], cols[iEpId]);
            if (runtimeMin > 0 && runtimeMin <= 240 && !entry.runtimeMinutes) {
              entry.runtimeMinutes = runtimeMin;
            }
          }
        } else if (keyVal.startsWith('user-series-') && epWatchCount > 0) {
          const entry = ensureEntry('tv', seriesName, undefined, 'tracking-v2');
          if (entry) {
            entry.watched = true;
            recordEpisodeCount(entry.key, epWatchCount);
          }
        }
      }
      continue;
    }

    if (isUserTvShowData) {
      detectedFormats.add('user_tv_show_data');
      const iShow = col('tv_show_name');
      const iSeen = col('nb_episodes_seen');
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const showName = (cols[iShow] || '').trim();
        const seen = safePositiveInt(cols[iSeen]);
        if (showName && seen > 0) {
          const entry = ensureEntry('tv', showName, undefined, 'user_tv_show_data');
          if (entry) {
            entry.watched = true;
            recordEpisodeCount(entry.key, seen);
          }
        }
      }
      continue;
    }

    if (isRewatchedEp) {
      detectedFormats.add('rewatched_episode');
      const iShow = col('tv_show_name');
      const iSeason = col('episode_season_number');
      const iEp = col('episode_number');
      const iEpId = col('episode_id');
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const showName = (cols[iShow] || '').trim();
        if (!showName) continue;
        const entry = ensureEntry('tv', showName, undefined, 'rewatched_episode');
        if (entry) {
          entry.watched = true;
          recordEpisode(entry.key, cols[iSeason], cols[iEp], cols[iEpId]);
        }
      }
      continue;
    }

    if (isSeenEpSource) {
      detectedFormats.add('seen_episode_source');
      const iShow = col('tv_show_name');
      const iSeason = col('episode_season_number');
      const iEp = col('episode_number');
      const iEpId = col('episode_id');
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const showName = (cols[iShow] || '').trim();
        if (!showName) continue;
        const entry = ensureEntry('tv', showName, undefined, 'seen_episode_source');
        if (entry) {
          entry.watched = true;
          recordEpisode(entry.key, cols[iSeason], cols[iEp], cols[iEpId]);
        }
      }
    }
  }

  let watchedMoviesCount = 0;
  let watchedSeriesCount = 0;
  let totalEpisodesCount = 0;
  let wantToWatchMoviesCount = 0;

  const entries: ParsedTvTimeEntry[] = [];
  map.forEach((entry) => {
    if (entry.mediaType === 'tv') {
      const fromSet = epSets.get(entry.key)?.size || 0;
      const fromExplicit = explicitEpCounts.get(entry.key) || 0;
      entry.watchedEpisodesCount = Math.max(fromSet, fromExplicit, entry.watched ? 1 : 0);
      const sMap = epMaps.get(entry.key);
      if (sMap && sMap.size > 0) {
        const obj: Record<string, number[]> = {};
        const sortedSeasons = Array.from(sMap.keys()).sort((a, b) => a - b).slice(0, 100);
        for (const sNum of sortedSeasons) {
          obj[String(sNum)] = Array.from(sMap.get(sNum)!).sort((a, b) => a - b);
        }
        entry.watchedEpisodes = obj;
      }
    }

    if (entry.watched) {
      if (entry.mediaType === 'movie') watchedMoviesCount++;
      else {
        watchedSeriesCount++;
        totalEpisodesCount += entry.watchedEpisodesCount;
      }
      entries.push(entry);
    } else if (entry.wantToWatch) {
      wantToWatchMoviesCount++;
      entries.push(entry);
    }
  });

  // Sort watched series/movies first for a cleaner progress feed
  entries.sort((a, b) => {
    if (a.watched !== b.watched) return a.watched ? -1 : 1;
    if (a.mediaType !== b.mediaType) return a.mediaType === 'tv' ? -1 : 1;
    return b.watchedEpisodesCount - a.watchedEpisodesCount;
  });

  return {
    filesProcessed: files.map((f) => f.name),
    detectedFormats: Array.from(detectedFormats),
    entries,
    watchedMoviesCount,
    watchedSeriesCount,
    totalEpisodesCount,
    wantToWatchMoviesCount,
    skippedFollowOnlyMovies,
  };
}

export interface TvTimeResolvedWriteItem {
  media: MediaItem;
  watched: boolean;
  wantToWatch: boolean;
  watchedEpisodesCount: number;
  watchedEpisodes?: Record<string, number[]>;
  runtimeFallback?: number;
}

function sanitizeImportedMedia(media: MediaItem, runtimeFallback?: number) {
  const rawNames =
    media.providerNames && media.providerNames.length > 0
      ? media.providerNames
      : media.providers?.map((p) => p.name) || [];

  const effectiveRuntime =
    media.runtime && media.runtime > 0
      ? Math.min(2000, Math.trunc(Number(media.runtime)))
      : runtimeFallback && runtimeFallback > 0
      ? Math.min(2000, Math.trunc(runtimeFallback))
      : 0;

  return {
    tmdbId: Math.max(1, Math.trunc(Number(media.tmdbId) || 1)),
    mediaType: media.mediaType,
    title: (media.title || '').trim().slice(0, 240) || 'Sem título',
    posterPath: (media.posterPath || '').slice(0, 200),
    backdropPath: (media.backdropPath || '').slice(0, 200),
    overview: (media.overview || '').slice(0, 2000),
    voteAverage: Math.max(0, Math.min(10, Number((Number(media.voteAverage) || 0).toFixed(1)))),
    releaseDate: (media.releaseDate || '').slice(0, 20),
    runtime: effectiveRuntime,
    numberOfSeasons: Math.max(0, Math.min(200, Math.trunc(Number(media.numberOfSeasons) || 0))),
    genreIds: Array.from(
      new Set((media.genreIds || []).map((n) => Math.trunc(Number(n))).filter((n) => n > 0))
    ).slice(0, 20),
    genres: (media.genres || [])
      .map((s) => String(s || '').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 20),
    providerIds: Array.from(
      new Set((media.providerIds || []).map((n) => Math.trunc(Number(n))).filter((n) => n > 0))
    ).slice(0, 30),
    providerNames: rawNames
      .map((s) => String(s || '').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 30),
  };
}

/**
 * Writes matched TV Time items into users/{uid}/mediaItems in safe chunks,
 * preserving existing user ratings and custom list memberships.
 */
export async function importTvTimeItemsToFirestore(
  uid: string,
  existingMap: Map<string, UserMediaItem>,
  resolvedItems: TvTimeResolvedWriteItem[],
  includeWantToWatch: boolean
): Promise<number> {
  // Deduplicate by itemKey in case multiple CSV aliases resolved to the same TMDB work
  const merged = new Map<string, TvTimeResolvedWriteItem>();
  for (const row of resolvedItems) {
    if (!row.watched && !(includeWantToWatch && row.wantToWatch)) continue;
    const key = row.media.itemKey;
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...row });
    } else {
      prev.watched = prev.watched || row.watched;
      prev.wantToWatch = prev.wantToWatch || row.wantToWatch;
      prev.watchedEpisodesCount = Math.max(prev.watchedEpisodesCount, row.watchedEpisodesCount);
      if (row.watchedEpisodes) {
        const mergedMap: Record<string, number[]> = { ...(prev.watchedEpisodes || {}) };
        for (const [sKey, eps] of Object.entries(row.watchedEpisodes)) {
          const s = new Set([...(mergedMap[sKey] || []), ...eps]);
          mergedMap[sKey] = Array.from(s).sort((a, b) => a - b);
        }
        prev.watchedEpisodes = mergedMap;
      }
      if (!prev.runtimeFallback && row.runtimeFallback) prev.runtimeFallback = row.runtimeFallback;
    }
  }

  const list = Array.from(merged.values());
  const CHUNK_SIZE = 200;
  let written = 0;

  try {
    for (let i = 0; i < list.length; i += CHUNK_SIZE) {
      const chunk = list.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const itemKey = item.media.itemKey;
        const ref = doc(db, 'users', uid, 'mediaItems', itemKey);
        const existing = existingMap.get(itemKey);
        const base = sanitizeImportedMedia(item.media, item.runtimeFallback);
        const safeEpCount =
          item.media.mediaType === 'tv'
            ? Math.max(
                existing?.watchedEpisodesCount || 0,
                Math.min(10000, Math.trunc(item.watchedEpisodesCount || 0))
              )
            : 0;

        if (existing) {
          const nextListIds =
            includeWantToWatch && item.wantToWatch && !item.watched
              ? Array.from(new Set([...existing.listIds, DEFAULT_LIST_ID])).slice(0, 25)
              : existing.listIds;
          const payload: Record<string, unknown> = {
            watched: existing.watched || item.watched,
            listIds: nextListIds,
            runtime: base.runtime > 0 ? base.runtime : existing.runtime || 0,
            numberOfSeasons:
              base.numberOfSeasons > 0 ? base.numberOfSeasons : existing.numberOfSeasons || 0,
            providerIds: base.providerIds.length > 0 ? base.providerIds : existing.providerIds || [],
            providerNames:
              base.providerNames.length > 0 ? base.providerNames : existing.providerNames || [],
            genres: base.genres.length > 0 ? base.genres : existing.genres || [],
            genreIds: base.genreIds.length > 0 ? base.genreIds : existing.genreIds || [],
            updatedAt: serverTimestamp(),
          };
          if (item.media.mediaType === 'tv' && safeEpCount > 0) {
            payload.watchedEpisodesCount = safeEpCount;
          }
          if (item.media.mediaType === 'tv' && item.watchedEpisodes && Object.keys(item.watchedEpisodes).length > 0) {
            const mergedEp: Record<string, number[]> = { ...(existing.watchedEpisodes || {}) };
            for (const [sKey, eps] of Object.entries(item.watchedEpisodes)) {
              const s = new Set([...(mergedEp[sKey] || []), ...eps]);
              mergedEp[sKey] = Array.from(s).sort((a, b) => a - b);
            }
            const limited: Record<string, number[]> = {};
            for (const k of Object.keys(mergedEp).slice(0, 100)) {
              limited[k] = mergedEp[k];
            }
            payload.watchedEpisodes = limited;
          }
          batch.update(ref, payload);
        } else {
          const listIds =
            includeWantToWatch && item.wantToWatch && !item.watched ? [DEFAULT_LIST_ID] : [];
          const docData: Record<string, unknown> = {
            itemKey,
            ownerId: uid,
            ...base,
            listIds,
            watched: item.watched,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (item.media.mediaType === 'tv' && safeEpCount > 0) {
            docData.watchedEpisodesCount = safeEpCount;
          }
          if (item.media.mediaType === 'tv' && item.watchedEpisodes && Object.keys(item.watchedEpisodes).length > 0) {
            const limited: Record<string, number[]> = {};
            for (const k of Object.keys(item.watchedEpisodes).slice(0, 100)) {
              limited[k] = item.watchedEpisodes[k];
            }
            docData.watchedEpisodes = limited;
          }
          batch.set(ref, docData);
        }
        written++;
      }

      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/mediaItems`);
  }

  return written;
}
