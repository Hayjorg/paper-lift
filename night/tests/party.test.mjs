// node night/tests/party.test.mjs
import { placePoints, ranksFrom, newParty, addResult, standings, leader, next } from '../party.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const r = ranksFrom([{ id: 'a', score: 10 }, { id: 'b', score: 30 }, { id: 'c', score: 30 }, { id: 'd', score: 5 }]);
ok(r.find(x => x.id === 'b').place === 1 && r.find(x => x.id === 'c').place === 1 && r.find(x => x.id === 'a').place === 3, 'ties share a place');
const p = placePoints(r);
ok(p.b === 4 && p.c === 4 && p.a === 2 && p.d === 1, '4 players: 4, 4, 2, 1 points');
ok(placePoints([{ id: 'x', place: 1 }, { id: 'y', place: 2 }]).y === 1, '2 players: second gets 1 point');
ok(Object.keys(placePoints([{ id: 5, place: 1 }, null, { id: 'z'.repeat(50), place: 1 }])).length === 0, 'bad entries are ignored');
const P = newParty(['g1', 'g2']);
addResult(P, [{ id: 'a', place: 1 }, { id: 'b', place: 2 }]);
ok(addResult(P, [{ id: 'b', place: 1 }]) === null, 'a game scores only once');
ok(leader(P) === 'a', 'leader wears the crown');
ok(next(P) === 'g2' && !P.done, 'moves to the next game');
addResult(P, [{ id: 'b', place: 1 }, { id: 'a', place: 2 }]);
ok(leader(P) === null && standings(P).every(s => s.pts === 3), 'a tie at the top has no crown');
ok(next(P) === null && P.done, 'party ends after the last game');
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
