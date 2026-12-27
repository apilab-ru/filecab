import './genre-map-control.scss';

import { useState } from 'react';
import { Button } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { GenreCombobox } from '../genre-combobox/genre-combobox';
import type { GenreMapControlProps } from './model-genre-map-control';

/** Picks an existing genre and maps the provider genre to it. */
export function GenreMapControl({
  genres,
  currentGenreId,
  suggestedKey,
  disabled,
  onMap,
}: GenreMapControlProps) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);
  const current = genres.find((genre) => genre.genreId === currentGenreId);
  const suggested = genres.find((genre) => genre.key === suggestedKey);
  const key = picked ?? current?.key ?? suggested?.key ?? null;

  return (
    <div className="genre-map-control">
      <GenreCombobox genres={genres} value={key} label={t('adminGenre')} onChange={setPicked} />
      <Button disabled={disabled || !key || key === current?.key} onClick={() => key && onMap(key)}>
        {t('adminMap')}
      </Button>
    </div>
  );
}
