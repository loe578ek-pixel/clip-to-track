import { describe, expect, it } from 'bun:test';
import { incrementPlayCount, rankMostPlayed } from './listeningStats';

const tracks = [
  { id: 'one', createdAt: new Date('2026-01-01') },
  { id: 'two', createdAt: new Date('2026-01-02') },
  { id: 'three', createdAt: new Date('2026-01-03') },
  { id: 'four', createdAt: new Date('2026-01-04') },
  { id: 'five', createdAt: new Date('2026-01-05') },
];

describe('listening stats', () => {
  it('shows exactly the four most played tracks in descending order', () => {
    const counts = { one: 2, two: 9, three: 4, four: 7, five: 1 };
    expect(rankMostPlayed(tracks, counts).map(track => track.id)).toEqual(['two', 'four', 'three', 'one']);
  });

  it('increments only the selected track', () => {
    expect(incrementPlayCount({ one: 2, two: 9 }, 'one')).toEqual({ one: 3, two: 9 });
  });
});
