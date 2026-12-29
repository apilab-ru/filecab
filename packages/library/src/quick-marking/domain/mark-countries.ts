import type { Locale } from '@filecab/contracts';
import type { TFunction } from 'i18next';

/**
 * The production countries that the Country filter offers, as ISO 3166-1 codes. No route lists
 * the countries of the catalog, so the list holds the main film and series producers.
 */
export const MARK_COUNTRIES = [
  'AR',
  'AU',
  'AT',
  'BE',
  'BR',
  'CA',
  'CH',
  'CL',
  'CN',
  'CO',
  'CZ',
  'DE',
  'DK',
  'ES',
  'FI',
  'FR',
  'GB',
  'GR',
  'HK',
  'HU',
  'IE',
  'IL',
  'IN',
  'IR',
  'IS',
  'IT',
  'JP',
  'KR',
  'MX',
  'NL',
  'NO',
  'NZ',
  'PL',
  'PT',
  'RO',
  'RU',
  'SE',
  'SU',
  'TH',
  'TR',
  'TW',
  'UA',
  'US',
  'ZA',
];

/** Returns the localized name of a country code. An unknown code shows as it is. */
export function countryName(t: TFunction, code: string, locale: Locale): string {
  // `Intl.DisplayNames` names the Soviet Union "Russia".
  if (code === 'SU') return t('quickMarkingFilterSovietUnion');

  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
