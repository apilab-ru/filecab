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
