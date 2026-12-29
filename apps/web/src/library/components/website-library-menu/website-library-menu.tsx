import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Status } from '@filecab/contracts';
import { LibraryMode, useWorkspace } from '@filecab/library';
import { LibraryMenu } from '@filecab/library/quick-marking';
import type { WebsiteLibraryMenuProps } from './model-website-library-menu';

/** Shows the quick marking menu of the own library: Rate watched and, on Mark, the private lists. */
export function WebsiteLibraryMenu({ mode, category }: WebsiteLibraryMenuProps) {
  const { state } = useWorkspace();
  const navigate = useNavigate();
  // The unrated Watched entries of all categories.
  const unrated = useMemo(() => {
    let count = 0;

    for (const { entry } of state.rows)
      if (!entry.deleted && entry.status === Status.Complete && entry.rating === 0) count += 1;

    return count;
  }, [state.rows]);

  return (
    <LibraryMenu
      unrated={unrated}
      onRateWatched={() => navigate(`/library/${category}?rate=watched`)}
      onOpenList={
        mode === LibraryMode.Mark
          ? (list) => navigate(`/${LibraryMode.Mark}/${category}?list=${list}`)
          : undefined
      }
    />
  );
}
