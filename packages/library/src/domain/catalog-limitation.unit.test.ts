import { describe, expect, it } from 'vitest';
import { EN } from '../i18n/locales/en';
import { RU } from '../i18n/locales/ru';
import { limitationMessageKey } from './catalog-limitation';

describe('catalog limitation message', () => {
  it('shows the provider unavailable message, not the scan limit message', () => {
    const key = limitationMessageKey('upstream-unavailable');

    expect(key).toBe('catalogUpstreamUnavailable');
    expect(EN.catalogUpstreamUnavailable).toBe(
      'The catalog provider is not available now. Only local results are shown.',
    );
    expect(RU.catalogUpstreamUnavailable).not.toBe(EN.catalogUpstreamUnavailable);
  });

  it('keeps the scan limit message for a scan limit', () => {
    expect(limitationMessageKey('lookahead-exhausted')).toBe('catalogLimited');
  });

  it('shows no message without a limitation', () => {
    expect(limitationMessageKey('none')).toBeNull();
    expect(limitationMessageKey(undefined)).toBeNull();
  });
});
