// Sorting and rating maths, kept apart from the screens so they are easy to test.

export function sortSongs(list, mode) {
  const by = {
    newest: (a, b) => b.id - a.id,
    oldest: (a, b) => a.id - b.id,
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }),
    // best average first; ties go to the song with more ratings, then more plays; unrated songs come last
    rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.ratingCount || 0) - (a.ratingCount || 0) || (b.plays || 0) - (a.plays || 0) || b.id - a.id,
    // most plays first; ties go to the better rating, then more ratings, then the newer song
    plays: (a, b) => (b.plays || 0) - (a.plays || 0) || (b.rating ?? -1) - (a.rating ?? -1) || (b.ratingCount || 0) - (a.ratingCount || 0) || b.id - a.id,
    adder: (a, b) => a.addedBy.localeCompare(b.addedBy) || b.id - a.id,
  }[mode];
  return by ? [...list].sort(by) : list; // "manual" keeps the playlist's own order
}

// What a song looks like after you give it `stars` (0 = remove your rating), so the screen can update at once
export function applyRating(song, stars) {
  const prev = song.myRating || 0;
  const count = (song.ratingCount || 0) - (prev ? 1 : 0) + (stars ? 1 : 0);
  const sum = (song.rating || 0) * (song.ratingCount || 0) - prev + stars;
  return { ...song, myRating: stars || null, ratingCount: count, rating: count ? sum / count : null };
}
