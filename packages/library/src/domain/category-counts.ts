import { Category, Status } from '@filecab/contracts';

/** The parts of an entry that the category tab counts read. */
interface CountedEntry {
  category: Category;
  status: Status | null;
  deleted?: boolean;
}

/**
 * Counts the titles of each category as the default library filters show them: hidden and
 * deleted entries do not count. A category without titles counts 0. See
 * library-ui.md#toolbar-and-views.
 */
export function categoryCounts(entries: CountedEntry[]): Record<Category, number> {
  const counts = Object.fromEntries(
    Object.values(Category).map((category) => [category, 0]),
  ) as Record<Category, number>;

  for (const entry of entries)
    if (!entry.deleted && entry.status !== Status.Hide) counts[entry.category] += 1;

  return counts;
}
