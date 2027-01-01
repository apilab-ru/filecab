import { describe, expect, it } from 'vitest';
import { Status } from '@filecab/contracts';
import { isViewingUrl, progressChange, ratingChange, statusChange } from './entry-form';

describe('entry form', () => {
  it('accepts only absolute HTTP and HTTPS viewing links', () => {
    expect(isViewingUrl('https://example.test/watch?id=001#episode')).toBe(true);
    expect(isViewingUrl('http://example.test')).toBe(true);
    expect(isViewingUrl('javascript:alert(1)')).toBe(false);
    expect(isViewingUrl('ftp://example.test/file')).toBe(false);
    expect(isViewingUrl('example.test/watch')).toBe(false);
  });

  it('sets Watching when progress starts an unstarted title', () => {
    expect(progressChange(null, 1)).toEqual({ progress: 1, status: Status.Process });
    expect(progressChange(Status.Planned, 3)).toEqual({ progress: 3, status: Status.Process });
    // Progress back to 0 and a started, finished or dropped title keep the status.
    expect(progressChange(Status.Planned, 0)).toEqual({ progress: 0 });
    expect(progressChange(Status.Complete, 5)).toEqual({ progress: 5 });
    expect(progressChange(Status.Drop, 5)).toEqual({ progress: 5 });
    expect(progressChange(Status.Hide, 5)).toEqual({ progress: 5 });
  });

  it('fills the progress when Watched is selected and the episode total is known', () => {
    expect(statusChange(Status.Complete, 12)).toEqual({ status: Status.Complete, progress: 12 });
    // Without a total, and for other statuses, the progress stays.
    expect(statusChange(Status.Complete, null)).toEqual({ status: Status.Complete });
    expect(statusChange(Status.Complete, 0)).toEqual({ status: Status.Complete });
    expect(statusChange(Status.Process, 12)).toEqual({ status: Status.Process });
    expect(statusChange(null, 12)).toEqual({ status: null });
  });

  it('sets Watched when a planned title gets a score', () => {
    expect(ratingChange(Status.Planned, 8, null)).toEqual({ rating: 8, status: Status.Complete });
    expect(ratingChange(Status.Planned, 8, 12)).toEqual({
      rating: 8,
      status: Status.Complete,
      progress: 12,
    });
    // Clear and every other status keep the status and the progress.
    expect(ratingChange(Status.Planned, 0, 12)).toEqual({ rating: 0 });
    expect(ratingChange(Status.Process, 8, 12)).toEqual({ rating: 8 });
    expect(ratingChange(Status.Drop, 8, 12)).toEqual({ rating: 8 });
    expect(ratingChange(null, 8, 12)).toEqual({ rating: 8 });
  });
});
