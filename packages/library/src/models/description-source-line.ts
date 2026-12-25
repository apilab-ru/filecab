/** The message keys of the description source labels. */
export type DescriptionSourceLabelKey =
  'descriptionSourceWikipedia' | 'descriptionSourceMachineTranslation';

/** The label and the optional article link of one description source line. */
export interface DescriptionSourceLine {
  labelKey: DescriptionSourceLabelKey;
  /** The HTTPS article link, or null when the source has no usable link. */
  href: string | null;
}
