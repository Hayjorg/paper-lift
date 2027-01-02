// Point and click on a page's own buttons with Game Night remotes. Works on any page that uses real
// buttons and links: hover shows a ring in the player's color, a press clicks the button under the
// cursor, or the nearest one within a thumb's width so small buttons are easy to hit.
import { nearest } from './aim.js?v=1798864460';
const SEL = 'button, a[href], [role=button], [data-tab], input[type=checkbox], input[type=radio], select, summary, label[for]';
const CSS = `.night-hover{outline:5px solid var(--night-c,#fff)!important;outline-offset:3px!important;box-shadow:0 0 0 9px color-mix(in srgb,var(--night-c,#fff) 30%,transparent)!important;transition:outline-color .1s}.in-night [data-pair]{display:none!important}`;

export function pointerUI(doc = document) {
  const win = doc.defaultView;
  if (!doc.getElementById('night-css')) { const s = doc.createElement('style'); s.id = 'night-css'; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s); }
  let list = [], listT = -1e9;
  const shown = el => {
    if (el.disabled || el.closest('[hidden],[inert],[aria-hidden=true],[data-night-skip]')) return false;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    if (r.bottom < 0 || r.right < 0 || r.top > win.innerHeight || r.left > win.innerWidth) return false;
    const cs = win.getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && !(cs.opacity !== '' && +cs.opacity === 0);
  };
  function targets() {
    const t = win.performance.now();
    if (t - listT > 250) { listT = t; list = [...doc.querySelectorAll(SEL)].filter(shown).map(el => ({ el, r: el.getBoundingClientRect() })); }
    return list;
  }
  const hov = new Map(); // player id -> element
  function at(x, y) {
    let el = doc.elementFromPoint ? doc.elementFromPoint(x, y) : null;
    el = el && el.closest ? el.closest(SEL) : null;
    if (el && shown(el)) return el;
    const n = nearest(targets(), x, y); return n ? n.el : null;
  }
  return {
    // is there anything to click right now (a menu is up)?
    get menu() { return targets().length > 0; },
    refresh() { listT = -1e9; },
    hover(id, x, y, color) {
      const el = x == null ? null : at(x, y), old = hov.get(id);
      if (old === el) return el;
      if (old) { hov.delete(id); if (![...hov.values()].includes(old)) old.classList.remove('night-hover'); }
      if (el) { hov.set(id, el); el.classList.add('night-hover'); el.style.setProperty('--night-c', color || '#fff'); }
      return el;
    },
    // click at a spot; returns the element clicked, or null when nothing is there
    click(x, y) {
      const el = at(x, y); if (!el) return null;
      try { el.focus && el.focus({ preventScroll: true }); } catch (e) {}
      el.click();
      listT = -1e9; return el;
    },
    clear() { for (const el of hov.values()) el.classList.remove('night-hover'); hov.clear(); }
  };
}
