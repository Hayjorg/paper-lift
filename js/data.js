// Planes, launch spots and upgrades. All names and numbers are original to this game.
// Plane stats: ld = glide ratio (distance per meter dropped at trim), trim = cruising speed (m/s),
// puffs = boosts per flight, grip = how strongly updrafts lift you, agile = pitch response.
export const PLANES = [
  { id: 'dart', name: 'Notebook Dart', cost: 0, ld: 5.2, trim: 11, puffs: 2, grip: 1.0, agile: 1.0,
    color: '#f7f4ea', fold: '#d9d3c0', blurb: 'Lined paper, one crease, lots of heart.' },
  { id: 'glider', name: 'Wide Glider', cost: 120, ld: 6.2, trim: 9.5, puffs: 2, grip: 1.25, agile: 0.95,
    color: '#fff3c4', fold: '#e8d58c', blurb: 'Big flat wings that love rising air.' },
  { id: 'swift', name: 'Swift Fold', cost: 450, ld: 6.8, trim: 14, puffs: 3, grip: 1.05, agile: 1.2,
    color: '#d8f0ff', fold: '#9fcbe8', blurb: 'Fast and sharp. Keeps its speed through dives.' },
  { id: 'kite', name: 'Kite Wing', cost: 1000, ld: 7.6, trim: 9, puffs: 3, grip: 1.6, agile: 1.0,
    color: '#ffd9e4', fold: '#eca5b9', blurb: 'Floats like a leaf. Updrafts throw it sky high.' },
  { id: 'comet', name: 'Foil Comet', cost: 2400, ld: 8.4, trim: 15, puffs: 4, grip: 1.35, agile: 1.3,
    color: '#e3e8ee', fold: '#a9b4c0', blurb: 'Candy-wrapper foil over a perfect fold.' },
];

// Launch spots: each one is higher, with stronger and taller updrafts and more balloons.
// kinds = the things on the ground that make updrafts in that place.
export const SPOTS = [
  { id: 'yard', name: 'Backyard Fence', cost: 0, h: 3, gap: 1.0, lift: 1.25, top: 1.0, balloons: 1.0,
    kinds: ['grill', 'patio', 'dryer'], theme: 'yard', blurb: 'Where every pilot starts.' },
  { id: 'barn', name: 'Barn Loft', cost: 200, h: 9, gap: 0.95, lift: 1.12, top: 1.3, balloons: 1.15,
    kinds: ['field', 'hay', 'silo'], theme: 'barn', blurb: 'Warm fields push the air up all afternoon.' },
  { id: 'tower', name: 'Water Tower', cost: 700, h: 20, gap: 0.9, lift: 1.25, top: 1.6, balloons: 1.25,
    kinds: ['lot', 'chimney', 'field'], theme: 'town', blurb: 'Hot parking lots and a smoky old factory.' },
  { id: 'roof', name: 'City Rooftop', cost: 1600, h: 42, gap: 0.85, lift: 1.4, top: 2.0, balloons: 1.4,
    kinds: ['vent', 'grate', 'stack'], theme: 'city', blurb: 'Steam vents and subway grates everywhere.' },
  { id: 'cliff', name: 'Lighthouse Cliff', cost: 3500, h: 70, gap: 0.8, lift: 1.55, top: 2.5, balloons: 1.6,
    kinds: ['ridge', 'spout', 'rocks'], theme: 'sea', blurb: 'Sea wind climbing the cliffs, and whales.' },
];

// Upgrades work on every plane. cost[i] is the price of level i+1.
export const UPGRADES = [
  { id: 'snap', name: 'Rubber Band Launcher', costs: [70, 220, 520], blurb: 'Every throw leaves your hand 15% faster per level.' },
  { id: 'crease', name: 'Crisper Folds', costs: [60, 180, 420], blurb: 'Glide 7% farther per level.' },
  { id: 'fins', name: 'Updraft Fins', costs: [90, 260, 600], blurb: 'Updrafts lift you 12% more per level.' },
  { id: 'puff', name: 'Extra Puff', costs: [150, 500], blurb: 'One more boost per flight.' },
  { id: 'clip', name: 'Paperclip Nose', costs: [120, 380], blurb: 'Steadier when slow, harder to stall.' },
  { id: 'prop', name: 'Rubber Band Propeller', costs: [180, 450, 900], blurb: 'A propeller on the nose. Hold Prop (Shift on a keyboard) for a burst of speed whenever you like. Each level winds it tighter. Balloons and updrafts wind it back up.' },
];

export const PLAYER_COLORS = ['#ff6b5e', '#18c6a4', '#ffbf2e', '#8f6bff'];
export const PLAYER_NAMES = ['Coral', 'Mint', 'Sunny', 'Violet'];

// Final stats for a plane with the owned upgrades.
export function planeStats(planeId, up = {}) {
  const p = PLANES.find(x => x.id === planeId) || PLANES[0];
  return {
    ...p,
    ld: p.ld * (1 + 0.07 * (up.crease | 0)),
    grip: p.grip * (1 + 0.12 * (up.fins | 0)),
    puffs: p.puffs + (up.puff | 0),
    clip: up.clip | 0,
    snap: up.snap | 0,
    prop: up.prop | 0,
    propMax: up.prop ? 2 + 1.5 * up.prop : 0, // seconds of spin in a full wind
  };
}

// Scraps earned for one plane's flight.
export function scrapsFor(r) {
  return Math.floor(r.dist / 10) + r.balloons * 2 + r.rides * 2 + (r.perfect ? 3 : 0) + (r.bestStreak > 1 ? (r.bestStreak - 1) * 4 : 0);
}
