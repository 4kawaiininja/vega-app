import {
  applyEpisodeMetadataFallback,
  applyProviderEpisodeMetadata,
  isGenericEpisodeTitle,
} from '../src/lib/providerEpisodeMetadata';
import type {ProviderMetadata} from '../src/lib/zustand/metadataOverrideStore';
import type {MetadataVideo} from '../src/lib/localContent/metadata';

const metadata: ProviderMetadata = {
  imdbId: 'tt123',
  type: 'series',
  title: 'Show',
  useEpisodeMetadata: true,
  videos: [
    {
      season: 2,
      episode: 3,
      title: 'Matched episode',
      overview: 'Full episode description',
      thumbnail: 'https://episode.jpg',
    },
  ],
};

const fallbackVideos: MetadataVideo[] = [
  {
    season: 2,
    episode: 3,
    title: 'Matched episode',
    overview: 'Full episode description',
    thumbnail: 'https://episode.jpg',
  },
];

const episode = {
  title: 'Episode 03',
  link: 'https://provider/episode',
  id: 'keep-id',
  quickDownload: true,
  description: 'Provider overview',
  image: 'https://provider.jpg',
};

it.each([
  ['Episode 03', 'Season 2'],
  ['Ep03', 'S02'],
  ['S02E03', 'Season 2'],
  ['Show.2x03.1080p.mkv', 'Season 2'],
  ['3', 'Season 2'],
  ['03 - Episode', '2'],
  ['Show.S02E03.mkv', 'Episodes'],
  ['Show.S02E03.1080p.mkv', 'Season 2'],
])('matches %s under %s', (title, season) => {
  const result = applyProviderEpisodeMetadata(
    {...episode, title},
    season,
    metadata,
  );
  expect(result).toEqual({
    ...episode,
    title: 'S2 E3 · Matched episode',
    description: 'Full episode description',
    image: 'https://episode.jpg',
  });
});

it.each([
  ['Episode 04', 'Season 2'],
  ['Episode 03', 'Unknown season'],
  ['S01E03', 'Season 2'],
  ['Trailer', 'Season 2'],
  ['Episode 3.5', 'Season 2'],
  ['1080p', 'Season 2'],
])('keeps unmatched or ambiguous %s under %s', (title, season) => {
  const original = {...episode, title};
  expect(applyProviderEpisodeMetadata(original, season, metadata)).toBe(
    original,
  );
});

it('is opt-in and does not remap movies', () => {
  expect(
    applyProviderEpisodeMetadata(episode, 'Season 2', {
      ...metadata,
      useEpisodeMetadata: false,
    }),
  ).toBe(episode);
  expect(
    applyProviderEpisodeMetadata(episode, 'Season 2', {
      ...metadata,
      useEpisodeMetadata: undefined,
    }),
  ).toBe(episode);
  expect(
    applyProviderEpisodeMetadata(episode, 'Season 2', {
      ...metadata,
      type: 'movie',
    }),
  ).toBe(episode);
});

it('keeps provider details when the matched metadata fields are absent', () => {
  expect(
    applyProviderEpisodeMetadata(episode, 'Season 2', {
      ...metadata,
      videos: [{season: 2, episode: 3}],
    }),
  ).toEqual(episode);
});

describe('applyEpisodeMetadataFallback', () => {
  it('fills missing description, thumbnail, and generic title from Cinemeta videos', () => {
    const bare = {title: 'Episode 03', link: 'https://provider/e3'};
    expect(
      applyEpisodeMetadataFallback(bare, 'Season 2', fallbackVideos),
    ).toEqual({
      title: 'S2 E3 · Matched episode',
      link: 'https://provider/e3',
      description: 'Full episode description',
      image: 'https://episode.jpg',
    });
  });

  it('uses explicit numeric seasonNumber and episodeNumber even with custom titles', () => {
    const numeric = {
      title: 'Custom Provider Title',
      link: 'https://provider/e3',
      seasonNumber: 2,
      episodeNumber: 3,
      image: 'not-a-valid-url',
    };
    expect(
      applyEpisodeMetadataFallback(numeric, 'Episodes', fallbackVideos),
    ).toEqual({
      ...numeric,
      title: 'Custom Provider Title',
      description: 'Full episode description',
      image: 'https://episode.jpg',
    });
  });

  it('uses fallbackSeasonNumber when provider omits seasonNumber on episode and title', () => {
    const ep = {title: 'Ep 3', link: 'https://provider/e3'};
    expect(
      applyEpisodeMetadataFallback(ep, 'Episodes', fallbackVideos, 2),
    ).toEqual({
      title: 'S2 E3 · Matched episode',
      link: 'https://provider/e3',
      description: 'Full episode description',
      image: 'https://episode.jpg',
    });
  });

  it('preserves existing rich provider title, description, and valid image URL', () => {
    const rich = {
      title: 'Provider Custom Name',
      link: 'https://provider/e3',
      seasonNumber: 2,
      episodeNumber: 3,
      description: 'Provider custom summary',
      image: 'https://provider.jpg',
    };
    expect(
      applyEpisodeMetadataFallback(rich, 'Season 2', fallbackVideos),
    ).toBe(rich);
  });

  it('guards against fractional episodes when no explicit episodeNumber is given', () => {
    const split = {title: 'Episode 3.5', link: 'https://provider/e3-5'};
    expect(
      applyEpisodeMetadataFallback(split, 'Season 2', fallbackVideos),
    ).toBe(split);
  });

  it('detects generic vs custom episode titles accurately', () => {
    expect(isGenericEpisodeTitle('Episode 1')).toBe(true);
    expect(isGenericEpisodeTitle('Ep03')).toBe(true);
    expect(isGenericEpisodeTitle('S02E03')).toBe(true);
    expect(isGenericEpisodeTitle('Show.S02E03.1080p.mkv')).toBe(true);
    expect(isGenericEpisodeTitle('3')).toBe(true);
    expect(isGenericEpisodeTitle('Ozymandias')).toBe(false);
    expect(isGenericEpisodeTitle('Episode 3: The Return')).toBe(false);
  });
});
