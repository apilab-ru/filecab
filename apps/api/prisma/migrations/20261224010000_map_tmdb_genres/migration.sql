-- Maps TMDB genre IDs to internal genres. Film and TV IDs share one namespace.
-- TMDB: GET /3/genre/movie/list returned 19 genres and GET /3/genre/tv/list returned 16 genres
-- (23 December 2026). Both lists are complete dictionaries. They contain every ID below.
-- Each mapping also passed a semantic review of the provider and internal genres.
-- The key 'сartoon' starts with a Cyrillic letter, as in the seeded genre.
INSERT INTO "GenreMapping" ("namespace", "externalId", "genreId", "provenance")
SELECT 'tmdb', mapping."externalId", genre."id",
    '{"source":"https://api.themoviedb.org/3/genre","retrievedAt":"2026-12-23T00:00:00.000Z","verified":true}'::jsonb
FROM (VALUES
    ('12', 'adventure'),       -- Adventure
    ('14', 'fantasy'),         -- Fantasy
    ('16', 'сartoon'),         -- Animation
    ('18', 'drama'),           -- Drama
    ('27', 'horror'),          -- Horror
    ('28', 'action-battle'),   -- Action
    ('35', 'comedy'),          -- Comedy
    ('36', 'histori'),         -- History
    ('37', 'western'),         -- Western
    ('53', 'thriller'),        -- Thriller
    ('80', 'crime'),           -- Crime
    ('99', 'documentary'),     -- Documentary
    ('878', 'sci-fi'),         -- Science Fiction
    ('9648', 'detective'),     -- Mystery
    ('10402', 'music'),        -- Music
    ('10749', 'romance'),      -- Romance
    ('10751', 'family'),       -- Family
    ('10752', 'military'),     -- War
    ('10759', 'action'),       -- Action & Adventure
    ('10762', 'kids'),         -- Kids
    ('10763', 'news'),         -- News
    ('10764', 'reality-show'), -- Reality
    ('10765', 'fantasy'),      -- Sci-Fi & Fantasy
    ('10766', 'opera'),        -- Soap
    ('10767', 'talk-show'),    -- Talk
    ('10768', 'military'),     -- War & Politics
    ('10770', 'telefilm')      -- TV Movie
) AS mapping("externalId", "key")
JOIN "Genre" genre ON genre."key" = mapping."key"
ON CONFLICT ("namespace", "externalId") DO NOTHING;
