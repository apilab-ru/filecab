import { describe, expect, test } from 'vitest';
import {
  MarkSwipeAxis,
  MarkSwipeDirection,
  MarkSwipeStage,
  markSwipeAxis,
  markSwipeOffset,
  markSwipeOpenOffset,
  markSwipePhase,
} from './mark-swipe';

const WIDTH = 400;

describe('markSwipePhase', () => {
  test('reveals the actions from 15 % and commits from 50 % of the row width', () => {
    expect(markSwipePhase(59, WIDTH).stage).toBe(MarkSwipeStage.Closed);
    expect(markSwipePhase(60, WIDTH)).toEqual({
      direction: MarkSwipeDirection.Right,
      stage: MarkSwipeStage.Reveal,
    });
    expect(markSwipePhase(199, WIDTH).stage).toBe(MarkSwipeStage.Reveal);
    expect(markSwipePhase(-200, WIDTH)).toEqual({
      direction: MarkSwipeDirection.Left,
      stage: MarkSwipeStage.Commit,
    });
  });

  test('cancels the commit when the swipe moves back below the threshold before release', () => {
    const moves = [120, 260, 150].map((offset) => markSwipePhase(offset, WIDTH).stage);

    expect(moves).toEqual([MarkSwipeStage.Reveal, MarkSwipeStage.Commit, MarkSwipeStage.Reveal]);
  });

  test('keeps a card at rest closed, also before the row has a width', () => {
    expect(markSwipePhase(0, WIDTH)).toEqual({ direction: null, stage: MarkSwipeStage.Closed });
    expect(markSwipePhase(30, 0).stage).toBe(MarkSwipeStage.Closed);
  });
});

describe('markSwipeAxis', () => {
  test('locks to the dominant direction only after the initial movement', () => {
    expect(markSwipeAxis(6, 2)).toBeNull();
    expect(markSwipeAxis(20, 5)).toBe(MarkSwipeAxis.Horizontal);
    expect(markSwipeAxis(-5, 20)).toBe(MarkSwipeAxis.Vertical);
  });

  test('gives a diagonal move to the scroll', () => {
    expect(markSwipeAxis(12, 12)).toBe(MarkSwipeAxis.Vertical);
  });
});

describe('markSwipeOffset', () => {
  test('keeps the card in place in a direction without actions', () => {
    expect(markSwipeOffset(-80, WIDTH, { right: true, left: false })).toBe(0);
    expect(markSwipeOffset(80, WIDTH, { right: true, left: false })).toBe(80);
  });

  test('stops the card at the row width', () => {
    expect(markSwipeOffset(-900, WIDTH, { right: true, left: true })).toBe(-WIDTH);
  });
});

describe('markSwipeOpenOffset', () => {
  test('opens the actions below the commit threshold on a narrow row', () => {
    const open = markSwipeOpenOffset(MarkSwipeDirection.Left, 2, 280);

    expect(open).toBeLessThan(0);
    expect(markSwipePhase(open, 280).stage).toBe(MarkSwipeStage.Reveal);
  });

  test('gives the space of two buttons to the button of a group', () => {
    expect(markSwipeOpenOffset(MarkSwipeDirection.Right, 1, WIDTH)).toBe(
      markSwipeOpenOffset(MarkSwipeDirection.Right, 2, WIDTH),
    );
  });
});
