// A game running inside Game Night gets its phones from the hub instead of pairing on its own.
// joinRoom() in each game's net.js calls nightRoom() when the page was opened by the hub, and gets
// back a room that looks the same to the game: pad messages in, tv messages out. The hub keeps the
// phones connected the whole night, so moving between games never needs a new code.
// Menus: the remote's cursor hovers and clicks the game's own buttons. A press over a button
// clicks it; a press anywhere else goes to the game as its normal button press.
import { pointerUI } from './pointer-ui.js?v=1798907950';

export const inParty = () => /[?&]party=1\b/.test(location.search);
// a game tells the hub who placed where ({ id: phone id, place: 1 is best }) when its match ends
export function nightResult(ranks) { if (!inNight()) return; try { window.parent.postMessage({ night: 'result', ranks }, location.origin); } catch (e) {} }
export const inNight = () => { try { return window.parent !== window && /[?&]night=1\b/.test(location.search) && window.parent.location.origin === location.origin; } catch (e) { return false; } };

// adapt(r) turns one remote { id, x, y (-1..1), a (held for the game), n (game presses so far) }
// into the game's own pad message.
export function nightRoom(onMsg, onState, adapt) {
  const ui = pointerUI(document), P = new Map();
  document.documentElement.classList.add('in-night');
  const post = m => { try { window.parent.postMessage(m, location.origin); } catch (e) {} };
  let menu = null;
  addEventListener('message', e => {
    if (e.source !== window.parent || e.origin !== location.origin || !e.data || e.data.night !== 'remote') return;
    const W = innerWidth, H = innerHeight, on = ui.menu;
    if (on !== menu) { menu = on; post({ night: 'menu', on }); }
    const seen = new Set();
    for (const r of e.data.players || []) {
      if (!r || typeof r.id !== 'string') continue;
      seen.add(r.id);
      let p = P.get(r.id); if (!p) { p = { ac: r.ac | 0, bc: r.bc | 0, n: 0, hold: false }; P.set(r.id, p); }
      const x = (r.x + 1) / 2 * W, y = (r.y + 1) / 2 * H;
      ui.hover(r.id, on && r.show ? x : null, y, r.c);
      for (; p.ac < (r.ac | 0); p.ac++) { if (on && ui.click(x, y)) p.hold = true; else p.n++; }
      if (!r.a) p.hold = false;
      for (; p.bc < (r.bc | 0); p.bc++) dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
      try { onMsg(adapt({ id: r.id, x: r.x, y: r.y, a: !!r.a && !p.hold, n: p.n })); } catch (er) {}
    }
    for (const id of P.keys()) if (!seen.has(id)) { P.delete(id); ui.hover(id, null); }
  });
  // the game's "All games" link goes back to the hub instead of opening a second hub inside this one
  document.addEventListener('click', e => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (a && /\/night\.html$/.test(new URL(a.href, location.href).pathname)) { e.preventDefault(); post({ night: 'home' }); }
  }, true);
  post({ night: 'ready' });
  setTimeout(() => onState && onState(true), 0);
  return { send(m) { if (m && typeof m === 'object') post({ night: 'tv', m }); }, get up() { return true; }, close() {} };
}
