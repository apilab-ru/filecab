import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { PublicLibraryHeadingProps } from './model-public-library-heading';
import './public-library-heading.scss';

/** Shows the owner of the open public library, with a Back button to the public libraries. */
export function PublicLibraryHeading({ username, onBack }: PublicLibraryHeadingProps) {
  const { t } = useTranslation();

  return (
    <div className="public-library-heading">
      {onBack && (
        <Button
          className="public-library-heading__back"
          aria-label={t('publicLibraryBack')}
          onClick={onBack}
        >
          <Icon name={IconName.Back} />
        </Button>
      )}
      <h1 className="public-library-heading__title" id="public-library-heading">
        {t('publicLibraryHeading', { username: username.toLowerCase() })}
      </h1>
    </div>
  );
}
