-- Adds an English label to each internal genre that has none (4 December 2026).
-- The labels are Filecab translations of the Russian labels. Genres with an English label keep it.
UPDATE "Genre" AS genre
SET "labels" = genre."labels" || jsonb_build_array(jsonb_build_object(
    'text', english.label,
    'language', 'en',
    'provenance', '{"source":"filecab","retrievedAt":"2026-12-04T00:00:00.000Z","verified":true}'::jsonb
))
FROM (VALUES
    ('adventure', 'Adventure'),
    ('fantasy', 'Fantasy'),
    ('сartoon', 'Animation'),
    ('drama', 'Drama'),
    ('horror', 'Horror'),
    ('action-battle', 'Action'),
    ('comedy', 'Comedy'),
    ('western', 'Western'),
    ('thriller', 'Thriller'),
    ('crime', 'Crime'),
    ('documentary', 'Documentary'),
    ('sci-fi', 'Science fiction'),
    ('detective', 'Detective'),
    ('music', 'Music'),
    ('romance', 'Romance'),
    ('family', 'Family'),
    ('military', 'Military'),
    ('action', 'Action & Adventure'),
    ('kids', 'Kids'),
    ('news', 'News'),
    ('reality-show', 'Reality show'),
    ('opera', 'Soap opera'),
    ('talk-show', 'Talk show'),
    ('telefilm', 'TV movie'),
    ('cars', 'Cars'),
    ('crazy', 'Dementia'),
    ('demons', 'Demons'),
    ('ecchi', 'Ecchi'),
    ('game', 'Game'),
    ('hentai', 'Hentai'),
    ('histori', 'Historical'),
    ('martial-arts', 'Martial arts'),
    ('mecha', 'Mecha'),
    ('parody', 'Parody'),
    ('samurai', 'Samurai'),
    ('school', 'School'),
    ('shoujo', 'Shoujo'),
    ('yuri', 'Yuri'),
    ('yang', 'Shounen'),
    ('yaoi', 'Shounen Ai'),
    ('space', 'Space'),
    ('sports', 'Sports'),
    ('super-power', 'Super power'),
    ('vampire', 'Vampire'),
    ('harem', 'Harem'),
    ('slice-of-life', 'Slice of life'),
    ('supernatural', 'Supernatural'),
    ('police', 'Police'),
    ('psychological', 'Psychological'),
    ('seinen', 'Seinen'),
    ('josei', 'Josei'),
    ('biography', 'Biography'),
    ('noir', 'Film noir'),
    ('musical', 'Musical'),
    ('short', 'Short film'),
    ('anime', 'Anime'),
    ('concert', 'Concert'),
    ('children', 'Children'),
    ('geg', 'Gag humor'),
    ('blood', 'Gore'),
    ('high-rate', 'High stakes'),
    ('isekai', 'Isekai'),
    ('iyashikei', 'Iyashikei'),
    ('triangle', 'Love triangle'),
    ('arts', 'Arts'),
    ('reincarnation', 'Reincarnation'),
    ('survival', 'Survival'),
    ('time', 'Time'),
    ('magic', 'Magic'),
    ('work', 'Workplace'),
    ('erotica', 'Erotica'),
    ('legacy-apilab-81', 'Yaoi'),
    ('legacy-apilab-83', 'Shoujo Ai'),
    ('legacy-apilab-84', 'Shoujo'),
    ('legacy-apilab-85', 'Military'),
    ('legacy-apilab-86', 'Kids'),
    ('legacy-apilab-87', 'Seinen'),
    ('legacy-apilab-88', 'Shounen Ai'),
    ('legacy-apilab-89', 'Gourmet'),
    ('legacy-apilab-92', 'Award winning'),
    ('legacy-apilab-93', 'Adult cast'),
    ('legacy-apilab-94', 'Anthropomorphic'),
    ('legacy-apilab-95', 'Childcare'),
    ('legacy-apilab-96', 'Combat sports'),
    ('legacy-apilab-97', 'Delinquents'),
    ('legacy-apilab-98', 'Educational'),
    ('legacy-apilab-99', 'Gag humor'),
    ('legacy-apilab-100', 'High stakes game'),
    ('legacy-apilab-101', 'Idols (female)'),
    ('legacy-apilab-102', 'Idols (male)'),
    ('legacy-apilab-103', 'Love polygon'),
    ('legacy-apilab-104', 'Mahou shoujo'),
    ('legacy-apilab-105', 'Medical'),
    ('legacy-apilab-106', 'Organized crime'),
    ('legacy-apilab-107', 'Otaku culture'),
    ('legacy-apilab-108', 'Performing arts'),
    ('legacy-apilab-109', 'Reverse harem'),
    ('legacy-apilab-110', 'Romantic subtext'),
    ('legacy-apilab-111', 'Showbiz'),
    ('legacy-apilab-112', 'Team sports'),
    ('legacy-apilab-113', 'Time travel'),
    ('legacy-apilab-114', 'Video game'),
    ('legacy-apilab-115', 'Visual arts'),
    ('legacy-apilab-116', 'Urban fantasy'),
    ('legacy-apilab-117', 'Organized crime'),
    ('legacy-apilab-118', 'Performing arts'),
    ('legacy-apilab-119', 'Pets'),
    ('legacy-apilab-120', 'Visual arts'),
    ('legacy-apilab-121', 'Villainess')
) AS english("key", label)
WHERE genre."key" = english."key"
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(genre."labels") AS item WHERE item->>'language' = 'en'
  );

-- Catalog snapshots copy genre labels, so take the current labels of each internal genre.
-- A library entry gets them from its catalog item at the next catalog refresh.
UPDATE "CatalogItem" AS item
SET "snapshot" = jsonb_set(
    item."snapshot",
    '{genres}',
    (
        SELECT jsonb_agg(
            CASE
                WHEN genre."id" IS NULL THEN snapshot_genre.value
                ELSE jsonb_set(snapshot_genre.value, '{labels}', genre."labels")
            END
            ORDER BY snapshot_genre.position
        )
        FROM jsonb_array_elements(item."snapshot"->'genres') WITH ORDINALITY AS snapshot_genre(value, position)
        LEFT JOIN "Genre" AS genre ON genre."id"::text = snapshot_genre.value->>'genreId'
    )
)
WHERE jsonb_typeof(item."snapshot"->'genres') = 'array'
  AND jsonb_array_length(item."snapshot"->'genres') > 0;

-- Cached search pages and metadata keep the old labels. The next request reads the provider again.
DELETE FROM "CatalogSearchCache";
DELETE FROM "CatalogMetadataCache";
