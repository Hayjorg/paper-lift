// Pairing: phones and the big screen meet in a WebSocket room on Hayden's Cloudflare relay
// (the same one Tin Tread uses; it only lets in pages hosted on hayjorg.github.io).
// Messages are absolute state, so a lost one never breaks input.
import { inNight, nightRoom } from '../night/bridge.js?v=1798907950';
export { inParty, nightResult } from '../night/bridge.js?v=1798907950';
export { ranksFrom } from '../night/party.js?v=1798907950';
import { steer } from '../night/aim.js?v=1798907950';
export const RELAY = 'wss://tintread-relay.crux-hayjorg.workers.dev';
export const canPair = () => location.protocol === 'https:' && /(^|\.)hayjorg\.github\.io$/.test(location.hostname)
  || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const makeCode = () => { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += L[(Math.random() * L.length) | 0]; return s; };
const topic = (code, k) => `planes/v1/${code}/${k}`;

// side: 'tv' listens for 'pad' messages, 'pad' listens for 'tv' messages.
export function joinRoom(code, side, onMsg, onState) {
  // inside Game Night, the hub's phones play this game and there is no separate code
  if (side === 'tv' && inNight()) return nightRoom(onMsg, onState, r => ({ k: 'pad', id: r.id, s: steer(r.x), p: steer(-r.y), th: r.a ? 1 : 0, pr: 0, cm: 0, sf: 0, ss: 0, bs: r.n, go: 0, ps: 0, hg: 0 }));
  const listen = topic(code, side === 'tv' ? 'pad' : 'tv'), say = topic(code, side);
  let ws = null, up = false, stop = false, backoff = 500, ping = null;
  function open() {
    if (stop) return;
    try { ws = new WebSocket(RELAY + '/room/' + code); } catch (e) { retry(); return; }
    ws.onopen = () => { up = true; backoff = 500; clearInterval(ping); ping = setInterval(() => { try { ws.send('ping'); } catch (e) {} }, 20000); onState && onState(true); };
    ws.onmessage = e => { if (e.data === 'pong') return; try { const o = JSON.parse(e.data); if (o && o.t === listen && o.m && typeof o.m === 'object') onMsg(o.m); } catch (er) {} };
    ws.onclose = () => { up = false; clearInterval(ping); onState && onState(false); retry(); };
    ws.onerror = () => {};
  }
  function retry() { if (stop) return; setTimeout(open, backoff); backoff = Math.min(backoff * 2, 8000); }
  open();
  return {
    send(m) { if (up) { try { ws.send(JSON.stringify({ t: say, m })); } catch (e) {} } },
    get up() { return up; },
    close() { stop = true; clearInterval(ping); try { ws && ws.close(); } catch (e) {} }
  };
}
