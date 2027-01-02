// Party playlist scoring: every game in the playlist reports who placed where, and each place earns
// points toward one Game Night champion. Pure functions, tested in Node.

// ranks: [{ id, place }] with place 1 = best (ties share a place). With n players, 1st gets n points,
// 2nd n-1 and so on, so a 2-player night and a 4-player night both feel fair.
export function placePoints(ranks) {
  const clean = (ranks || []).filter(r => r && typeof r.id === 'string' && r.id.length <= 40 && Number.isFinite(+r.place));
  const n = clean.length, out = {};
  for (const r of clean) out[r.id] = Math.max(1, n - (Math.max(1, +r.place | 0) - 1));
  return out;
}
// turn a list of { id, score } (higher is better) into ranks with shared places for ties
export function ranksFrom(list) {
  const s = [...list].sort((a, b) => b.score - a.score);
  return s.map((r, i) => ({ id: r.id, place: 1 + s.findIndex(q => q.score === r.score) }));
}
export function newParty(games) { return { games: [...games], i: 0, totals: {}, done: false, scored: -1 }; }
// add one game's result once; returns the points given this game
export function addResult(P, ranks) {
  if (!P || P.done || P.scored === P.i) return null;
  const pts = placePoints(ranks);
  for (const id in pts) P.totals[id] = (P.totals[id] || 0) + pts[id];
  P.scored = P.i;
  return pts;
}
export function standings(P) {
  return Object.entries(P.totals).map(([id, pts]) => ({ id, pts })).sort((a, b) => b.pts - a.pts);
}
// the leader wears the crown; nobody does on a tie at the top
export function leader(P) {
  const s = standings(P);
  return s.length && (s.length === 1 || s[0].pts > s[1].pts) ? s[0].id : null;
}
export function next(P) { P.i++; if (P.i >= P.games.length) P.done = true; return P.done ? null : P.games[P.i]; }
