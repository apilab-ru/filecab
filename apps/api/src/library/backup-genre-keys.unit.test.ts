import { expect, test } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { emptySnapshot } from '@filecab/contracts';
import { BackupSnapshotDto } from './backup.dto';

const OPTIONS = { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true };

/** Converts and validates the genres of one backup snapshot as the request pipe does. */
function check(genres: unknown) {
  const snapshot = plainToInstance(BackupSnapshotDto, { ...emptySnapshot(), genres });

  return { genres: snapshot.genres, errors: validateSync(snapshot, OPTIONS).length };
}

test('backup snapshot genres are keys, and genres of an earlier backup become keys', () => {
  expect(check(['adventure', 'comedy'])).toEqual({ genres: ['adventure', 'comedy'], errors: 0 });
  expect(
    check([
      { genreId: 'g-1', key: 'adventure', labels: { ru: 'Приключения', en: 'Adventure' } },
      { genreId: 'g-2', key: 'comedy', labels: [{ text: 'Комедия', language: 'ru' }] },
    ]),
  ).toEqual({ genres: ['adventure', 'comedy'], errors: 0 });
  expect(check([{ genreId: 'g-1' }]).errors).toBeGreaterThan(0);
  expect(check('adventure').errors).toBeGreaterThan(0);
});

/** Validates one backup snapshot with the given fields as the request pipe does. */
function errors(fields: Record<string, unknown>): number {
  const snapshot = plainToInstance(BackupSnapshotDto, { ...emptySnapshot(), ...fields });

  return validateSync(snapshot, OPTIONS).length;
}

test('backup snapshots accept title and description maps and reject the lists of earlier backups', () => {
  const provenance = { source: 'x', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true };

  expect(
    errors({
      titles: { en: 'Attack on Titan OAD', ru: 'Атака титанов OVA', 'ja-Latn': 'Shingeki' },
      descriptions: { ru: 'Описание', en: 'Description' },
    }),
  ).toBe(0);
  expect(errors({ titles: [{ text: 'Title', language: 'en', provenance }] })).toBeGreaterThan(0);
  expect(
    errors({ descriptions: [{ text: 'Описание', language: 'und', provenance }] }),
  ).toBeGreaterThan(0);
  expect(errors({ originalTitle: null })).toBeGreaterThan(0);
  expect(errors({ titles: { short: 'AoT' } })).toBeGreaterThan(0);
  expect(errors({ titles: { en: ' padded ' } })).toBeGreaterThan(0);
  expect(errors({ descriptions: { ja: '説明' } })).toBeGreaterThan(0);
});

test('backup snapshots accept source references and reject the references of earlier backups', () => {
  const provenance = { source: 'x', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true };

  expect(errors({ references: [{ source: 'tmdb', id: 'movie/603' }] })).toBe(0);
  expect(
    errors({
      references: [
        { namespace: 'imdb', entity: 'title', id: 'tt1', granularity: 'film', provenance },
      ],
    }),
  ).toBeGreaterThan(0);
  expect(errors({ references: [{ source: 'IMDb', id: 'tt1' }] })).toBeGreaterThan(0);
  expect(errors({ references: [{ source: 'imdb', id: '' }] })).toBeGreaterThan(0);
});
