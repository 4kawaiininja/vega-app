import type {EpisodeLink} from './providers/types';
import type {ProviderMetadata} from './zustand/metadataOverrideStore';
import type {MetadataVideo} from './localContent/metadata';
import {parseEpisodeName} from './localContent/model';

const FRACTIONAL_EPISODE_RE = /(?:e|episode\s*|ep\s*|^\s*)\d+\.\d{1,2}(?!\d)(?:\D|$)/i;
const VALID_HTTP_URL_RE = /^https?:\/\//i;
const GENERIC_EPISODE_TITLE_RE =
  /^(?:s\d{1,3}[ ._-]*e\d{1,4}|\d{1,3}x\d{1,4}|(?:episode|ep\.?|e|part|pt\.?)\s*#?\d{1,4}(?:\s*[-–·:]\s*(?:episode|ep\.?))?|\d{1,4}(?:\s*[-–·:]\s*(?:episode|ep\.?|watch|stream|play|hd|full))?|(?:watch|stream|play)\s*(?:episode|ep\.?|#)?\s*\d{1,4}|episode\s*#?\d{1,4}\s*(?:full|hd|online))$/i;

const isValidHttpUrl = (value?: string): boolean => {
  const trimmed = value?.trim();
  return Boolean(trimmed && VALID_HTTP_URL_RE.test(trimmed));
};

const toPositiveSeason = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;

const toPositiveEpisode = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : undefined;

export function isGenericEpisodeTitle(rawTitle?: string): boolean {
  const trimmed = rawTitle?.trim();
  if (!trimmed) return true;
  if (GENERIC_EPISODE_TITLE_RE.test(trimmed)) return true;
  // Release-style filenames like "Show.S02E03.1080p.WEB-DL.mkv" are noisy placeholders.
  if (/\.(?:mkv|mp4|avi|mov|webm|m4v)$/i.test(trimmed)) return true;
  return false;
}

function resolveEpisodeNumbers(
  episode: EpisodeLink,
  seasonTitle: string,
  fallbackSeasonNumber?: number,
): {season: number; number: number} | null {
  const explicitSeason =
    toPositiveSeason(episode.seasonNumber) ??
    toPositiveSeason(fallbackSeasonNumber);
  const explicitNumber = toPositiveEpisode(episode.episodeNumber);

  // Fractional/split episodes must not be silently matched to an integer episode
  // unless the provider gave an explicit numeric episode identifier.
  if (
    explicitNumber === undefined &&
    FRACTIONAL_EPISODE_RE.test(episode.title || '')
  ) {
    return null;
  }

  const seasonMatch =
    seasonTitle.match(/(?:^|[^a-z0-9])(?:season[ ._-]*|s)(\d{1,3})(?!\d)/i) ||
    seasonTitle.match(/^\s*(\d{1,3})\s*$/);
  const dropdownSeason = seasonMatch ? Number(seasonMatch[1]) : undefined;
  const parsed = parseEpisodeName(episode.title || '', seasonTitle);
  const bareNumber = (episode.title || '').match(
    /^\s*(\d{1,4})(?:\s*$|[ .:_-](?!\d))/,
  );

  const season = explicitSeason ?? parsed.season ?? dropdownSeason;
  const number =
    explicitNumber ??
    parsed.episode ??
    (bareNumber ? Number(bareNumber[1]) : undefined);

  if (season === undefined || number === undefined) return null;
  // Guard against conflicting season numbers parsed from episode title vs dropdown.
  if (
    explicitSeason === undefined &&
    dropdownSeason !== undefined &&
    dropdownSeason !== season
  ) {
    return null;
  }
  return {season, number};
}

export function applyProviderEpisodeMetadata<T extends EpisodeLink>(
  episode: T,
  seasonTitle: string,
  metadata?: ProviderMetadata,
): T {
  if (!metadata?.useEpisodeMetadata || metadata.type !== 'series')
    return episode;
  // Keep manual override strict when relying on title/dropdown matching.
  const seasonMatch =
    seasonTitle.match(/(?:^|[^a-z0-9])(?:season[ ._-]*|s)(\d{1,3})(?!\d)/i) ||
    seasonTitle.match(/^\s*(\d{1,3})\s*$/);
  const dropdownSeason = seasonMatch ? Number(seasonMatch[1]) : undefined;
  const parsed = parseEpisodeName(episode.title, seasonTitle);
  const season = parsed.season ?? dropdownSeason;
  const bareNumber = episode.title.match(/^\s*(\d{1,4})(?:\s*$|[ .:_-](?!\d))/);
  const number =
    parsed.episode ?? (bareNumber ? Number(bareNumber[1]) : undefined);
  if (
    season === undefined ||
    number === undefined ||
    (dropdownSeason !== undefined && dropdownSeason !== season)
  )
    return episode;
  // Fractional/split episodes must not be silently matched to an integer episode.
  if (FRACTIONAL_EPISODE_RE.test(episode.title)) return episode;
  const matched = metadata.videos?.find(
    video => video.season === season && video.episode === number,
  );
  if (!matched) return episode;
  return {
    ...episode,
    title: matched.title?.trim()
      ? `S${season} E${number} · ${matched.title}`
      : episode.title,
    description: matched.overview?.trim() || episode.description,
    image: matched.thumbnail?.trim() || episode.image,
  };
}

/**
 * Automatically fills missing episode title, description, and thumbnail fields
 * from Cinemeta (IMDb-keyed) metadata without overwriting rich provider data.
 */
export function applyEpisodeMetadataFallback<T extends EpisodeLink>(
  episode: T,
  seasonTitle: string,
  videos?: MetadataVideo[],
  fallbackSeasonNumber?: number,
): T {
  if (!videos?.length) return episode;
  const ids = resolveEpisodeNumbers(episode, seasonTitle, fallbackSeasonNumber);
  if (!ids) return episode;

  const matched = videos.find(
    video => video.season === ids.season && video.episode === ids.number,
  );
  if (!matched) return episode;

  const matchedTitle = matched.title?.trim();
  const matchedOverview = matched.overview?.trim();
  const matchedThumb = matched.thumbnail?.trim();

  const shouldReplaceTitle =
    Boolean(matchedTitle) && isGenericEpisodeTitle(episode.title);
  const shouldFillDescription =
    Boolean(matchedOverview) && !episode.description?.trim();
  const shouldFillImage =
    isValidHttpUrl(matchedThumb) && !isValidHttpUrl(episode.image);

  if (!shouldReplaceTitle && !shouldFillDescription && !shouldFillImage) {
    return episode;
  }

  return {
    ...episode,
    title: shouldReplaceTitle
      ? `S${ids.season} E${ids.number} · ${matchedTitle}`
      : episode.title,
    description: shouldFillDescription ? matchedOverview : episode.description,
    image: shouldFillImage ? matchedThumb : episode.image,
  };
}
