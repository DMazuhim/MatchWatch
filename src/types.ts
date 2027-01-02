export type MediaType = 'movie' | 'tv';
export type MediaTypeFilter = 'all' | 'movie' | 'tv';

export interface DirectProviderLink {
  webUrl: string;
  deeplinkUrl?: string;
}

export interface WatchProvider {
  id: number;
  name: string;
  logoPath: string;
}

export interface GenreOption {
  id: number;
  name: string;
}

export interface MediaItem {
  itemKey: string;
  tmdbId: number;
  mediaType: MediaType;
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
  providers?: WatchProvider[];
}

export interface FavoriteMediaRef {
  itemKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
}

export type PrivacyLevel = 'public' | 'friends';
export type InvitePolicy = 'everyone' | 'friends';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  photoURL?: string;
  bio?: string;
  favoriteItems?: FavoriteMediaRef[];
  streamingIds: number[];
  onboardingCompleted?: boolean;
  privacyLevel?: PrivacyLevel;
  allowInvitesFrom?: InvitePolicy;
  dismissedKeys?: string[];
  blockedUids?: string[];
  streamingAlertKeys?: string[];
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  handle: string;
  photoURL?: string;
  bio?: string;
  favoriteItems?: FavoriteMediaRef[];
  streamingIds: number[];
  privacyLevel?: PrivacyLevel;
  allowInvitesFrom?: InvitePolicy;
  watchedCount?: number;
  movieCount?: number;
  tvCount?: number;
  totalHours?: number;
  topGenres?: string[];
}

export interface UserList {
  id: string;
  ownerId: string;
  name: string;
  isDefaultWantToWatch: boolean;
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
  lastAddedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface UserMediaItem extends MediaItem {
  ownerId: string;
  listIds: string[];
  watched: boolean;
  userRating?: number;
  watchedEpisodesCount?: number;
  watchedEpisodes?: Record<string, number[]>;
  watchedAt?: { seconds: number; nanoseconds: number } | null;
  nextEpisodeToAirDate?: string;
  nextEpisodeToAirLabel?: string;
}

export interface Friendship {
  id: string;
  requesterId: string;
  recipientId: string;
  participantIds: string[];
  status: 'pending' | 'accepted';
  requesterName?: string;
  recipientName?: string;
  requesterHandle?: string;
  recipientHandle?: string;
}

export interface MatchSession {
  id: string;
  code: string;
  creatorId: string;
  participantIds: string[];
  matchRule: 'all' | 'majority';
  status: 'active' | 'matched' | 'closed';
  matchedItemKey?: string;
  matchedTitle?: string;
  mediaTypeFilter: MediaTypeFilter;
  minRating: number;
  maxRuntime: number;
  creatorListId?: string;
  creatorListName?: string;
}

export interface MatchParticipant {
  uid: string;
  displayName: string;
  photoURL?: string;
  streamingIds: number[];
  selectedListId?: string;
  selectedListName?: string;
}

export interface MatchCandidate extends MediaItem {
  addedByUids: string[];
  addedByNames: string[];
}

export interface MatchSwipe {
  uid: string;
  itemKey: string;
  decision: 'accept' | 'reject';
}

export interface MediaFilters {
  mediaType: MediaTypeFilter;
  query: string;
  genreIds: number[];
  providerIds: number[];
  onlyMyStreamings: boolean;
  minRating: number;
  yearFrom: number;
  yearTo: number;
  runtimeBucket: 'all' | 'short' | 'medium' | 'long';
  sortBy: 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';
}

export interface PersonCredit {
  id: number;
  name: string;
  role: string;
  profilePath: string;
  isGuest?: boolean;
}

export interface EpisodeCredits {
  seasonNumber: number;
  episodeNumber: number;
  cast: PersonCredit[];
  directors: PersonCredit[];
  writers: PersonCredit[];
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string;
  posterPath: string;
  overview: string;
}

export interface EpisodeSummary {
  id: number;
  episodeNumber: number;
  name: string;
  overview: string;
  stillPath: string;
  airDate: string;
  runtime: number;
  voteAverage: number;
}

export interface NextEpisodeInfo {
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  airDate: string;
}

export interface MediaFullDetails extends MediaItem {
  originalTitle: string;
  tagline: string;
  status: string;
  numberOfEpisodes?: number;
  nextEpisodeToAir?: NextEpisodeInfo | null;
  trailerKey?: string;
  trailerName?: string;
  providerLinks?: Record<string, DirectProviderLink>;
  cast: PersonCredit[];
  directors: PersonCredit[];
  writers: PersonCredit[];
  seasons: SeasonSummary[];
}

export interface SeasonDetail {
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string;
  posterPath: string;
  episodes: EpisodeSummary[];
}

export type ForumScopeType = 'work' | 'season' | 'episode';

export interface ForumPost {
  id: string;
  itemKey: string;
  scopeType: ForumScopeType;
  scopeKey: string;
  seasonNumber?: number;
  episodeNumber?: number;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorPhotoURL?: string;
  content: string;
  spoiler: boolean;
  rating?: number;
  parentId?: string;
  replyToName?: string;
  mediaType?: 'image' | 'gif';
  mediaUrl?: string;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface ForumReaction {
  postId: string;
  scopeKey: string;
  uid: string;
  type: 'like' | 'dislike';
}

export type CharacterVoteType = 'best' | 'worst';

export interface CharacterVote {
  scopeKey: string;
  itemKey: string;
  voteType: CharacterVoteType;
  personId: number;
  personName: string;
  characterName: string;
  profilePath?: string;
  uid: string;
}

export interface PersonCreditItem extends MediaItem {
  role: string;
  department: 'cast' | 'crew';
  popularity: number;
}

export interface PersonDetail {
  id: number;
  name: string;
  biography: string;
  birthday: string;
  deathday: string;
  placeOfBirth: string;
  knownForDepartment: string;
  profilePath: string;
  credits: PersonCreditItem[];
}

export interface SuggestionItem extends MediaItem {
  matchScore: number;
  reasons: string[];
  breakdown: {
    genre: number;
    cast: number;
    runtime: number;
    rating: number;
    affinity: number;
  };
}

export interface SuggestionProfileSummary {
  watchedCount: number;
  topGenres: Array<{ id: number; name: string; count: number }>;
  avgRuntime: number;
  avgRating: number;
  favoritePeople: Array<{ id: number; name: string; profilePath: string; role: string }>;
  seedTitles: string[];
}

export interface SuggestionsResponse {
  results: SuggestionItem[];
  profileSummary: SuggestionProfileSummary;
}

export type RecommendationAudience = 'all_friends' | 'direct';

export interface FriendRecommendation {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorPhotoURL?: string;
  audienceType: RecommendationAudience;
  recipientId?: string;
  recipientName?: string;
  allowedViewerIds: string[];
  itemKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath?: string;
  releaseDate?: string;
  voteAverage: number;
  note: string;
  spoiler: boolean;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export type NotificationType =
  | 'recommendation'
  | 'friend_request'
  | 'friend_accepted'
  | 'forum_reply'
  | 'match_found'
  | 'match_join';

export interface NotificationItem {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  actorHandle: string;
  type: NotificationType;
  title: string;
  body: string;
  targetType: 'media' | 'feed' | 'match' | 'friends' | 'profile';
  targetId?: string;
  read: boolean;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface SharedListItem {
  itemKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  releaseDate?: string;
  voteAverage: number;
}

export interface SharedListSnapshot {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerHandle: string;
  name: string;
  items: SharedListItem[];
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}

export type ReportTargetType = 'forum_post' | 'recommendation' | 'user';
export type ReportReason = 'spam' | 'spoiler' | 'offense' | 'inappropriate' | 'other';

