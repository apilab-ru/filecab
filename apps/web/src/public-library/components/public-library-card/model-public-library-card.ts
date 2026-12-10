import { Category, type PublicLibrarySummary } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** Supplies the library that the card shows. */
export interface PublicLibraryCardProps {
  library: PublicLibrarySummary;
}

/** The label of each title count, in order. */
export const COUNT_LABELS = [
  { category: Category.Anime, label: 'anime' },
  { category: Category.Films, label: 'films' },
  { category: Category.Tv, label: 'publicLibrariesTv' },
] as const satisfies { category: Category; label: MessageKey }[];

/** The number of poster places on each card. */
export const POSTER_PLACES = 5;

/** The avatar colors. All of them have sufficient contrast with the white letter. */
const AVATAR_COLORS = [
  '#3346c8',
  '#b4532a',
  '#3f7d3a',
  '#8a3f8f',
  '#0f7c80',
  '#b0345a',
  '#5b6479',
  '#2b6cb0',
  '#7a5a1e',
];

/** Selects an avatar color. A username always gets the same color. */
export function avatarColor(username: string): string {
  let hash = 0;

  for (const character of username) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;

  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}
