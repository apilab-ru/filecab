-- The daily jobs find the references and the linked library entries of a catalog item.
CREATE INDEX "CatalogReference_catalogId_idx" ON "CatalogReference"("catalogId");

CREATE INDEX "LibraryEntry_catalogId_idx" ON "LibraryEntry"("catalogId");
