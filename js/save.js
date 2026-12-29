// Progress kept in this browser: scraps, what you own, upgrades, best distances and settings.
const KEY = 'paperlift.save.v1';
export const fresh = () => ({ scraps: 0, planes: ['dart'], plane: 'dart', spots: ['yard'], spot: 'yard', up: {}, best: {}, flights: 0, total: 0, music: true, sfx: true });
export function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === 'object') return Object.assign(fresh(), s); } catch (e) {}
  return fresh();
}
export function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
