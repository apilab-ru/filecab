import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Category } from '@filecab/contracts';
import { PageCaptureView } from '../../components/page-capture-view/page-capture-view';
import { usePopupQuery } from '../../hooks/use-popup-query';
import type { PageCapturePageProps } from './model-page-capture-page';

/** Connects the Page tab view to the popup route: the category path and the `q` title. */
export function PageCapturePage({ read }: PageCapturePageProps) {
  const [title, setTitle] = usePopupQuery();
  const navigate = useNavigate();
  const location = useLocation();
  const { category } = useParams();

  return (
    <PageCaptureView
      read={read}
      routeCategory={category as Category | undefined}
      title={title}
      onTitleChange={setTitle}
      onRead={(next, pageTitle) => {
        const search = new URLSearchParams(location.search);

        if (pageTitle) search.set('q', pageTitle);

        // One route change keeps the category for the Search tab and the title together.
        navigate({ pathname: `/page/${next}`, search: search.toString() }, { replace: true });
      }}
      onCategoryChange={(next) =>
        navigate({ pathname: `/page/${next}`, search: location.search }, { replace: true })
      }
    />
  );
}
