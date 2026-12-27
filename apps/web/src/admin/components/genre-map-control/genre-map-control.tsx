import './genre-map-control.scss';

import { useState } from 'react';
import { Button, Select } from '@filecab/ui';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import type { GenreMapControlProps } from './model-genre-map-control';

/** Picks an existing genre and maps the provider genre to it. */
export function GenreMapControl({ genres, disabled, onMap }: GenreMapControlProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [key, setKey] = useState<string | null>(null);

  return (
    <div className="genre-map-control">
      <Select
        aria-label={t('adminGenre')}
        value={key}
        options={genres.map((genre) => ({
          value: genre.key,
          label: genre.labels[locale] ?? genre.key,
        }))}
        onValueChange={setKey}
        dropdown
      />
      <Button disabled={disabled || !key} onClick={() => key && onMap(key)}>
        {t('adminMap')}
      </Button>
    </div>
  );
}
