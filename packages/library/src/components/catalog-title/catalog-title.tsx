import { Tooltip } from '@filecab/ui';
import type { CatalogTitleProps } from './model-catalog-title';
import './catalog-title.scss';

/** Shows a read-only catalog title. A tooltip lists the catalog titles in every language. */
export function CatalogTitle({ title, titles }: CatalogTitleProps) {
  const languages = Object.entries(titles);

  if (!languages.length) return <p className="catalog-title">{title}</p>;

  return (
    <Tooltip
      trigger={
        <p className="catalog-title" tabIndex={0}>
          {title}
        </p>
      }
    >
      {languages.map(([language, text]) => (
        <div key={language}>
          {language}: <bdi lang={language === 'und' ? undefined : language}>{text}</bdi>
        </div>
      ))}
    </Tooltip>
  );
}
