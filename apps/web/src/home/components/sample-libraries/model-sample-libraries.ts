/** One sample public library of the Share section. It is an illustration, not user data. */
export interface SampleLibrary {
  username: string;
  titles: number;
  color: string;
}

/** The sample public libraries, in order. */
export const SAMPLE_LIBRARIES: SampleLibrary[] = [
  { username: 'vik', titles: 265, color: '#4f6a8f' },
  { username: 'mira', titles: 148, color: '#8b4a3a' },
  { username: 'kenji', titles: 93, color: '#5f7d4e' },
];
