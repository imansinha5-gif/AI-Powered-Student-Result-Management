// Paints an original deep-space scene (nebula, sun, rings, planets) behind the app.
const canvas = document.createElement("canvas");
canvas.className = "space";
canvas.setAttribute("aria-hidden", "true");
document.body.prepend(canvas);

let seed;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = t => t * t * (3 - 2 * t);
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y) => { let s = 0, a = .5; for (let o = 0; o < 5; o++) { s += a * noise(x, y); x *= 2.1; y *= 2.1; a /= 2; } return s; };

// A soft patchy layer drawn small and scaled up.
function cloud(w, h, pixel) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data.set(pixel(x / w, y / h), (y * w + x) * 4);
  g.putImageData(img, 0, 0);
  return c;
}
const surface = cloud(256, 256, (x, y) => { const v = (fbm(x * 9, y * 14) - .5) * 520 + 128; return [v, v, v, 255]; });

function glow(g, x, y, r, stops) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([at, color]) => f.addColorStop(at, color));
  g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
}

// A lit sphere: the side facing the sun gets the light and a bright atmosphere rim.
function planet(g, x, y, r, sun, [day, mid, night], rim) {
  const angle = Math.atan2(sun.y - y, sun.x - x), dx = Math.cos(angle), dy = Math.sin(angle);
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  const f = g.createRadialGradient(x + dx * r * .95, y + dy * r * .95, 0, x + dx * r * .7, y + dy * r * .7, r * 1.7);
  f.addColorStop(0, day); f.addColorStop(.38, mid); f.addColorStop(1, night);
  g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalCompositeOperation = "overlay"; g.globalAlpha = .55; g.drawImage(surface, x - r, y - r, r * 2, r * 2);
  g.restore();
  g.save(); g.lineCap = "round"; g.shadowColor = rim; g.strokeStyle = rim;
  for (const [spread, width] of [[1.5, r * .008], [1.05, r * .016], [.6, r * .022]]) {
    g.shadowBlur = r * .09; g.lineWidth = width; g.beginPath(); g.arc(x, y, r, angle - spread, angle + spread); g.stroke();
  }
  g.restore();
}

function paint() {
  const light = document.documentElement.dataset.theme === "light";
  const d = Math.min(window.devicePixelRatio || 1, 1.5), W = window.innerWidth, H = window.innerHeight, S = Math.max(W, H);
  canvas.width = W * d; canvas.height = H * d;
  const g = canvas.getContext("2d"); g.scale(d, d);
  seed = 7;
  const sun = { x: W * .66, y: H * .48 };

  const base = g.createLinearGradient(0, 0, W, H);
  (light ? ["#4a63a8", "#b98ac4", "#ffc9a0"] : ["#02040c", "#0a0f22", "#04050b"]).forEach((c, i) => base.addColorStop(i / 2, c));
  g.fillStyle = base; g.fillRect(0, 0, W, H);

  const nebula = cloud(360, 220, (x, y) => {
    const warm = Math.max(0, 1 - Math.hypot(x - .68, (y - .38) * 1.2) * 1.8);
    const n = fbm(x * 5 + fbm(x * 3, y * 3) * 2, y * 4);
    const a = Math.min(1, Math.max(0, n - .38) * 3.2) * (.5 + warm * .8);
    const hot = light ? [255, 226, 170] : [235, 98, 30], cool = light ? [196, 222, 255] : [38, 92, 170];
    return [...hot.map((h, i) => cool[i] + (h - cool[i]) * Math.min(1, warm * 1.7)), a * 215];
  });
  g.drawImage(nebula, 0, 0, W, H);

  for (let i = 0; i < W * H / 1400; i++) {
    const x = rnd() * W, y = rnd() * H, r = rnd() ** 6 * 1.8 + .25;
    g.fillStyle = rnd() > .8 ? "#ffd7a8" : "#e4eeff"; g.globalAlpha = .3 + rnd() * .7;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    if (r > 1.5) glow(g, x, y, r * 6, [[0, "#bcd8ff88"], [1, "#bcd8ff00"]]);
  }
  g.globalAlpha = 1;

  g.globalCompositeOperation = "lighter";
  glow(g, sun.x, sun.y, S * .42, [[0, "#fff4c8"], [.07, "#ffc24dcc"], [.28, "#e0621855"], [1, "#00000000"]]);
  g.save(); g.translate(sun.x, sun.y); g.rotate(.32); g.scale(1, .035);
  glow(g, 0, 0, S * .6, [[0, "#ffffffdd"], [.3, "#ffb35a55"], [1, "#00000000"]]); g.restore();
  // Ring system sweeping from the sun toward the lower right.
  g.save(); g.translate(sun.x + W * .02, sun.y + H * .09); g.rotate(.32);
  for (let i = 0; i < 90; i++) {
    const rx = S * (.14 + i * .0048);
    g.strokeStyle = `rgba(255,${185 + (rnd() * 50 | 0)},${130 + (rnd() * 60 | 0)},${rnd() * .22 * (1 - i / 120)})`;
    g.lineWidth = .5 + rnd() * 3; g.beginPath(); g.ellipse(0, 0, rx, rx * .17, 0, 0, 7); g.stroke();
  }
  g.restore();
  g.globalCompositeOperation = "source-over";

  const moon = light ? ["#fff0d0", "#c98f86", "#554a80"] : ["#ffca80", "#7a3d1d", "#0b0807"];
  planet(g, W * .55, H * .33, S * .075, sun, moon, "#ffd08a");
  planet(g, W * .25, H * .13, S * .024, sun, moon, "#ffc37a");
  planet(g, W * .93, H * .14, S * .009, sun, moon, "#cfe4ff");
  planet(g, W * .84, H * .87, S * .012, sun, moon, "#cfe4ff");
  const giant = light ? ["#f4fbff", "#6f8fbe", "#2c3566"] : ["#4f7480", "#14232c", "#020407"];
  planet(g, W * .08, H * 1.06, Math.max(H * .66, W * .25), sun, giant, light ? "#ffffff" : "#9fe6ff");

  glow(g, W / 2, H / 2, S * .75, [[.55, "#00000000"], [1, light ? "#2a1d5233" : "#000000aa"]]);
}

let timer;
window.addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(paint, 200); });
new MutationObserver(paint).observe(document.documentElement, { attributeFilter: ["data-theme"] });
paint();
