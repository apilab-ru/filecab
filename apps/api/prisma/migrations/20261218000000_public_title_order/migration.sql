-- Match Intl.Collator with numeric ordering and base sensitivity.
-- Equal titles use the entry ID instead of a byte comparison.
CREATE COLLATION "filecab_title_en" (provider = icu, locale = 'en-u-kn-true-ks-level1', deterministic = false);
CREATE COLLATION "filecab_title_ru" (provider = icu, locale = 'ru-u-kn-true-ks-level1', deterministic = false);
