import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MobileSkeleton } from '../mobile-skeleton/mobile-skeleton';
import { LOAD_MORE_PLACEHOLDERS, type LoadMoreProps } from './model-load-more';
import './load-more.scss';

/** Shows skeletons at the end of a list and loads more entries when they become visible. */
export function LoadMore({ layout, onLoad }: LoadMoreProps) {
  const { t } = useTranslation();
  const element = useRef<HTMLDivElement>(null);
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
    <div ref={element} className="load-more" role="status" aria-label={t('loadingMoreTitles')}>
      <MobileSkeleton layout={layout} count={LOAD_MORE_PLACEHOLDERS} />
    </div>
  );
}
