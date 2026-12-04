import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { LoadMoreProps } from './model-load-more';
import './load-more.scss';

/** Shows "Loading more titles…" at the end of a list and loads more entries when it is visible. */
export function LoadMore({ onLoad }: LoadMoreProps) {
  const { t } = useTranslation();
  const element = useRef<HTMLParagraphElement>(null);
  const load = useRef(onLoad);

  load.current = onLoad;

  useEffect(() => {
    const target = element.current;

    if (!target) return;

    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) load.current();
      },
      { rootMargin: '200px 0px' },
    );

    observer.observe(target);

    return () => observer.disconnect();
  });

  return (
    <p ref={element} className="load-more" role="status">
      {t('loadingMoreTitles')}
    </p>
  );
}
