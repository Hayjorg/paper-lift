// A flat paper plane picture for menus and the phone screen.
export function drawPlaneShape(ctx, x, y, L, ang, look, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.moveTo(L * 0.52, L * 0.06); ctx.lineTo(-L * 0.48, -L * 0.2); ctx.lineTo(-L * 0.46, L * 0.2); ctx.fill();
  // far wing
  ctx.fillStyle = look.fold; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.5, -L * 0.3); ctx.lineTo(-L * 0.36, -L * 0.04); ctx.closePath(); ctx.fill();
  // body keel
  ctx.fillStyle = look.fold; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.48, L * 0.02); ctx.lineTo(-L * 0.44, L * 0.16); ctx.closePath(); ctx.fill();
  // near wing
  ctx.fillStyle = look.color; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.5, -L * 0.16); ctx.lineTo(-L * 0.4, L * 0.05); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = Math.max(1, L * 0.025); ctx.stroke();
  // colored wing edge for the player
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, L * 0.06); ctx.beginPath(); ctx.moveTo(L * 0.42, -L * 0.012); ctx.lineTo(-L * 0.5, -L * 0.16); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = Math.max(1, L * 0.02); ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.44, -L * 0.05); ctx.stroke();
  ctx.restore();
}
