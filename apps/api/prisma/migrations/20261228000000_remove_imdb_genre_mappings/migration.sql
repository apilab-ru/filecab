-- Removes the legacy genre mappings of the namespace `imdb`, seeded from an old genre list.
-- No adapter supplies this namespace and snapshots keep only internal genre keys.
-- The internal genres stay: each of them also has a mapping in another namespace.
DELETE FROM "GenreMappingConflict" WHERE "namespace" = 'imdb';
DELETE FROM "GenreMapping" WHERE "namespace" = 'imdb';
