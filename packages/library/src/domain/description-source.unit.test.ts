import { describe, expect, it } from 'vitest';
import { Locale, descriptionFor, emptySnapshot, type Snapshot } from '@filecab/contracts';
import { descriptionSourceFor, descriptionSourceLine, httpsUrlOrNull } from './description-source';

const ARTICLE = 'https://en.wikipedia.org/wiki/Example';

/** Builds a snapshot with the given descriptions and their sources. */
function snapshotWith(
  descriptions: Snapshot['descriptions'],
  descriptionSources: Snapshot['descriptionSources'],
): Snapshot {
  return { ...emptySnapshot(), descriptions, descriptionSources };
}

describe('description source line', () => {
  it('shows the source of the language that is shown after a fallback', () => {
    const snapshot = snapshotWith(
      { en: 'Description' },
      { en: { source: 'wikipedia', url: ARTICLE }, ru: { source: 'smotret' } },
    );
    const shown = descriptionFor(snapshot, Locale.Ru, '', '');

    expect(shown.language).toBe('en');
    expect(descriptionSourceLine(descriptionSourceFor(snapshot, shown))).toEqual({
      labelKey: 'descriptionSourceWikipedia',
      href: ARTICLE,
    });
  });

  it('shows the source of the shown language, not of the other language', () => {
    const snapshot = snapshotWith(
      { en: 'Description', ru: 'Описание' },
      { en: { source: 'wikipedia', url: ARTICLE }, ru: { source: 'machine-translation' } },
    );
    const shown = descriptionFor(snapshot, Locale.Ru, '', '');

    expect(descriptionSourceLine(descriptionSourceFor(snapshot, shown))).toEqual({
      labelKey: 'descriptionSourceMachineTranslation',
      href: null,
    });
  });

  it('shows nothing for a catalog provider source', () => {
    const snapshot = snapshotWith({ ru: 'Описание' }, { ru: { source: 'smotret' } });
    const shown = descriptionFor(snapshot, Locale.Ru, '', '');

    expect(descriptionSourceLine(descriptionSourceFor(snapshot, shown))).toBeNull();
  });

  it('shows nothing for a user comment', () => {
    const snapshot = snapshotWith({}, null);

    expect(
      descriptionSourceFor(snapshot, descriptionFor(snapshot, Locale.En, 'Note', '')),
    ).toBeNull();
  });

  it('treats a snapshot from an older server without descriptionSources as no source', () => {
    // Older servers omit the field, so the client gets undefined instead of null.
    const { descriptionSources, ...legacy } = emptySnapshot();
    const snapshot = { ...legacy, descriptions: { en: 'Description' } } as Snapshot;

    expect(descriptionSourceFor(snapshot, descriptionFor(snapshot, Locale.En, '', ''))).toBeNull();
  });

  it('shows the source text without a link for a non-HTTPS article URL', () => {
    for (const url of [
      'http://en.wikipedia.org/wiki/Example',
      'javascript:alert(1)',
      'not a url',
    ]) {
      expect(descriptionSourceLine({ source: 'wikipedia', url })).toEqual({
        labelKey: 'descriptionSourceWikipedia',
        href: null,
      });
    }
    expect(descriptionSourceLine({ source: 'wikipedia' })).toEqual({
      labelKey: 'descriptionSourceWikipedia',
      href: null,
    });
  });

  it('keeps an HTTPS article URL as the link', () => {
    expect(httpsUrlOrNull(ARTICLE)).toBe(ARTICLE);
    expect(httpsUrlOrNull(undefined)).toBeNull();
  });
});
