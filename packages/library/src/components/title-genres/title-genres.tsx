import { useTranslation } from 'react-i18next';
import { useGenreLabel } from '../../hooks/use-genre-label';
import { GENRE_ICONS, type TitleGenresProps } from './model-title-genres';
import '../../styles/genre-icons/genre-icons.scss';
import './title-genres.scss';

/** Shows genre icons over a poster. Each icon names its genre and can apply the genre filter. */
export function TitleGenres({ genres, onSelect }: TitleGenresProps) {
  const { t } = useTranslation();
  const labelOf = useGenreLabel();
  const icons = genres.flatMap((genre) => {
    const glyph = GENRE_ICONS[genre];

    return glyph ? [{ genre, glyph, label: labelOf(genre) }] : [];
  });

  if (!icons.length) return null;

  return (
    <ul className="title-genres" aria-label={t('genres')}>
      {icons.map(({ genre, glyph, label }) => (
        <li className="title-genres__item" key={genre}>
          {onSelect ? (
            <button
              type="button"
              className="title-genres__button"
              title={label}
              aria-label={t('filterByGenre', { genre: label })}
              onClick={() => onSelect(genre)}
            >
              <span className="genre-icon" aria-hidden="true">
                {glyph}
              </span>
            </button>
          ) : (
            <span
              className="title-genres__icon genre-icon"
              role="img"
              aria-label={label}
              title={label}
            >
              {glyph}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
