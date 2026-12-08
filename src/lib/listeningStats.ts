export interface ListeningTrack {
  id: string;
  createdAt?: Date;
}

/** Return the requested number of tracks, ordered by real playback starts. */
export function rankMostPlayed<T extends ListeningTrack>(
  tracks: T[],
  playCounts: Record<string, number>,
  limit = 4,
): T[] {
  return [...tracks]
    .sort((a, b) => {
      const countDifference = (playCounts[b.id] || 0) - (playCounts[a.id] || 0);
      if (countDifference !== 0) return countDifference;
      return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
    })
    .slice(0, limit);
}

export function incrementPlayCount(
  counts: Record<string, number>,
  trackId: string,
): Record<string, number> {
  return { ...counts, [trackId]: (counts[trackId] || 0) + 1 };
}
