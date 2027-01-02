// The Game Night room on Hayden's Cloudflare relay (the same one the games use; it only lets in
// pages hosted on hayjorg.github.io). Messages are absolute state, so a lost one never breaks input.
export const RELAY = 'wss://tintread-relay.crux-hayjorg.workers.dev';
export const canPair = () => location.protocol === 'https:' && /(^|\.)hayjorg\.github\.io$/.test(location.hostname)
  || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const makeCode = () => { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 4; i++) s += L[(Math.random() * L.length) | 0]; return s; };
const topic = (code, k) => `night/v1/${code}/${k}`;

// side 'tv' (the hub) hears 'pad' messages; side 'pad' (a phone) hears 'tv' messages
export function joinNight(code, side, onMsg, onState) {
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
