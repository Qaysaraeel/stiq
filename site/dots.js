// The dot grid on the backdrop card: dots flee the cursor and spring back, clicks and new cards send a ripple.
const panel = document.querySelector(".panel");
const canvas = document.createElement("canvas");
panel.append(canvas);
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const GAP = 24, REACH = 130, K = 90, C = 9;

let dots = [], waves = [], mouse = null, raf = 0, last = 0, base = "#0002", accent = "#ff6a2b";

function paint() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const d of dots) {
    const hot = Math.min(1, d.hot);
    ctx.globalAlpha = 1;
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(d.x, d.y, 1.3 + hot * 1.6, 0, 7);
    ctx.fill();
    if (hot > 0.02) {
      ctx.globalAlpha = hot;
      ctx.fillStyle = accent;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function tick(now) {
  const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
  last = now;
  let moving = false;
  for (const w of waves) w.r += 620 * dt;
  waves = waves.filter((w) => w.r < w.max);
  for (const d of dots) {
    let tx = d.hx, ty = d.hy, hot = 0;
    if (mouse) {
      const dx = d.hx - mouse.x, dy = d.hy - mouse.y, dist = Math.hypot(dx, dy);
      if (dist < REACH) {
        const f = (1 - dist / REACH) ** 2;
        tx += (dx / (dist || 1)) * f * 26;
        ty += (dy / (dist || 1)) * f * 26;
        hot = 1 - dist / REACH;
      }
    }
    for (const w of waves) {
      const dx = d.hx - w.x, dy = d.hy - w.y, dist = Math.hypot(dx, dy);
      const band = 1 - Math.abs(dist - w.r) / 46;
      if (band > 0) {
        const fade = 1 - w.r / w.max;
        tx += (dx / (dist || 1)) * band * fade * 20;
        ty += (dy / (dist || 1)) * band * fade * 20;
        hot = Math.max(hot, band * fade);
      }
    }
    d.vx += (-K * (d.x - tx) - C * d.vx) * dt;
    d.vy += (-K * (d.y - ty) - C * d.vy) * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.hot += (hot - d.hot) * Math.min(1, dt * 10);
    if (Math.abs(d.vx) + Math.abs(d.vy) > 0.6 || Math.abs(d.hot - hot) > 0.01) moving = true;
  }
  paint();
  raf = moving || waves.length ? requestAnimationFrame(tick) : 0;
}

function wake() {
  if (!still && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

/// Sends a ring through the dots from a point given in window coordinates.
export function ripple(clientX, clientY) {
  if (still) return;
  const r = panel.getBoundingClientRect();
  waves.push({ x: clientX - r.left, y: clientY - r.top, r: 0, max: Math.hypot(r.width, r.height) * 0.8 });
  wake();
}

function build() {
  const w = panel.clientWidth, h = panel.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement);
  base = css.getPropertyValue("--dot").trim();
  accent = css.getPropertyValue("--orange").trim();
  dots = [];
  for (let y = GAP / 2; y < h; y += GAP) {
    for (let x = GAP / 2; x < w; x += GAP) dots.push({ hx: x, hy: y, x, y, vx: 0, vy: 0, hot: 0 });
  }
  paint();
}

const point = (e) => {
  const r = panel.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};
addEventListener("pointermove", (e) => { mouse = point(e); wake(); });
addEventListener("pointerdown", (e) => {
  if (!(e.target instanceof Element && e.target.closest("a, button, .card"))) ripple(e.clientX, e.clientY);
});
const leave = () => { mouse = null; wake(); };
addEventListener("pointerup", (e) => { if (e.pointerType === "touch") leave(); });
addEventListener("pointercancel", leave);
document.documentElement.addEventListener("pointerleave", leave);
addEventListener("resize", build);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", build);
build();
setTimeout(() => ripple(innerWidth / 2, innerHeight / 2), 900);
