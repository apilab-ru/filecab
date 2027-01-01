import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { Category } from '@filecab/contracts';
import { Button, Icon, IconName } from '@filecab/ui';
import type { MessageKey } from '../../../models/message-key';
import type { EmptyLibraryProps } from './model-empty-library';
import './empty-library.scss';

const TITLES = {
  [Category.Anime]: 'quickMarkingPageEmptyAnime',
  [Category.Films]: 'quickMarkingPageEmptyFilms',
  [Category.Tv]: 'quickMarkingPageEmptyTv',
} as const satisfies Record<Category, MessageKey>;

/** Offers quick marking and the catalog for a category without entries. */
export function EmptyLibrary({ category }: EmptyLibraryProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="empty-library">
      <span className="empty-library__icon">
        <Icon name={IconName.Library} />
      </span>
      <h2 className="empty-library__title">{t(TITLES[category])}</h2>
      <p className="empty-library__text">{t('quickMarkingPageEmptyText')}</p>
      <Button
        className="fc-button--primary empty-library__mark"
        onClick={() => navigate(`/mark/${category}`)}
      >
        <Icon name={IconName.Check} />
        {t('quickMarkingPageEmptyButton')}
      </Button>
      <Link className="empty-library__catalog" to={`/catalog/${category}`}>
        {t('quickMarkingPageEmptyCatalog')}
      </Link>
    </div>
  );
}
