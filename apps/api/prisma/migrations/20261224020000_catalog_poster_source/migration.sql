-- Records the TMDB file name of a stored poster, so that a changed poster is downloaded again.
-- A null value is an unknown source: the file is served, but counts as out of date.
ALTER TABLE "CatalogPoster" ADD COLUMN "sourceFile" TEXT;
