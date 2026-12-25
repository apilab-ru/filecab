import { useTranslation } from 'react-i18next';
import { TMDB_LOGO_ALT, TMDB_LOGO_URL } from './model-tmdb-attribution';
import './tmdb-attribution.scss';

/** Shows the TMDB logo and the notice that TMDB does not endorse or certify the product. */
export function TmdbAttribution() {
  const { t } = useTranslation();

  return (
    <div className="tmdb-attribution">
      <img className="tmdb-attribution__logo" src={TMDB_LOGO_URL} alt={TMDB_LOGO_ALT} />
      <p className="tmdb-attribution__notice">{t('tmdbNotice')}</p>
    </div>
  );
}
