import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as si from 'simple-icons';
import subsetFont from 'subset-font';

const U = (p) => new URL(p, import.meta.url);
const cfg = JSON.parse(await readFile(U('./config.json')));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const CYC = 12;

// ---------- dados ----------
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let data = null;
try { data = JSON.parse(await readFile(U('./data/github.json'))); } catch {}
const sample = !data;
if (sample) {
  const r = rng(7), days = [], end = new Date(); end.setUTCHours(0, 0, 0, 0);
  for (let i = 370; i >= 0; i--) {
    const v = r();
    days.push({ date: new Date(end - i * 864e5).toISOString().slice(0, 10), contributionCount: v < 0.55 ? 0 : v < 0.8 ? 1 + Math.floor(r() * 3) : v < 0.95 ? 4 + Math.floor(r() * 5) : 9 + Math.floor(r() * 8) });
  }
  data = { commits: 120, prs: 8, issues: 5, stars: 3, repos: 4, languages: { TypeScript: 18698610, PLpgSQL: 612076, Shell: 528997, CSS: 66619, Dart: 57143 }, total: days.reduce((a, d) => a + d.contributionCount, 0), days };
}
const days = data.days;
let longest = { len: 0, s: 0, e: -1 }, run = 0, start = 0;
days.forEach((d, i) => { if (d.contributionCount > 0) { if (!run) start = i; run++; if (run > longest.len) longest = { len: run, s: start, e: i }; } else run = 0; });
let ce = days.length - 1; if (ce >= 0 && days[ce].contributionCount === 0) ce--;
let cl = 0; while (ce - cl >= 0 && days[ce - cl].contributionCount > 0) cl++;
const current = { len: cl, s: ce - cl + 1, e: ce };
const fmtD = (i) => { const d = days[i]?.date; return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : '-'; };
const dd = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const range = (x) => (x.len ? `${fmtD(x.s)} a ${fmtD(x.e)}` : 'sem sequência');

// ---------- tema ----------
const T = {
  light: { bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', lv: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'], glare: '#FFFFFF' },
  dark: { bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', lv: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'], glare: '#FFB3B5' }
};
const mix = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const shade = (th, k, n) => { const lv = T[th].lv, pos = (k / (n - 1)) * 4, i = Math.min(3, Math.floor(pos)); return mix(lv[i], lv[i + 1], pos - i); };

// ---------- fonte ----------
const fdir = (w) => fileURLToPath(new URL(`../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff`, import.meta.url));
const FONTS = { 400: await readFile(fdir(400)), 700: await readFile(fdir(700)) };
const fontCss = async (text) => {
  const chars = [...new Set(text + ' 0123456789')].join('');
  let css = '';
  for (const w of [400, 700]) css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${(await subsetFont(FONTS[w], chars, { targetFormat: 'woff2' })).toString('base64')}) format('woff2')}`;
  return css;
};

// ---------- animação (tudo na mesma linha do tempo de 12s) ----------
const KF = {
  pop: (s) => `0%,${s}%{opacity:0;transform:scale(.3)}${s + 4}%{opacity:1;transform:scale(1)}88%{opacity:1;transform:scale(1)}94%,100%{opacity:0;transform:scale(.3)}`,
  fade: (s) => `0%,${s}%{opacity:0}${s + 4}%{opacity:1}88%{opacity:1}94%,100%{opacity:0}`,
  flip: (s) => `0%,${s}%{opacity:0;transform:scaleX(0)}${s + 5}%{opacity:1;transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(0)}`,
  drop: (s) => `0%,${s}%{opacity:0;transform:translateY(-30px)}${s + 4}%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(-30px)}`
};
function newCard(w, h, th) {
  const used = new Map();
  const A = (kind, s) => { s = Math.max(1, Math.min(80, Math.round(s))); used.set(kind + s, [kind, s]); return kind + s; };
  return { w, h, th, t: T[th], A, used };
}
async function finish(c, body, extra = '', label = false) {
  const { w, h, t } = c;
  const lab = label && sample ? `<text x="${w - 28}" y="46" text-anchor="end" font-size="12" class="s">Sample data</text>` : '';
  const all = body + lab;
  let css = await fontCss(unesc(all.replace(/<[^>]+>/g, '')));
  css += `text{font-family:JBM,monospace;fill:${t.text}}.s{fill:${t.sub}}.b{font-weight:700}`;
  for (const [name, [kind, s]] of c.used) css += `.${name}{animation:${name} ${CYC}s infinite;transform-box:fill-box;transform-origin:center}@keyframes ${name}{${KF[kind](s)}}`;
  css += extra + '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img"><style>${css}</style><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="14" fill="${t.bg}" stroke="${t.border}"/>${all}</svg>`;
}
const sq = (x, y, s, fill, cls = '', extra = '') => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${Math.max(2, s / 5)}" fill="${fill}"${cls ? ` class="${cls}"` : ''}${extra}/>`;
const wrap = (text, max) => { const out = []; let line = ''; for (const wd of text.split(' ')) { if ((line + ' ' + wd).trim().length > max) { out.push(line); line = wd; } else line = (line + ' ' + wd).trim(); } if (line) out.push(line); return out.slice(0, 3); };
const fnv = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7); };

// ---------- fonte de pixels 5x7 ----------
const GL = 'A:01110 10001 10001 11111 10001 10001 10001|B:11110 10001 10001 11110 10001 10001 11110|C:01110 10001 10000 10000 10000 10001 01110|D:11110 10001 10001 10001 10001 10001 11110|E:11111 10000 10000 11110 10000 10000 11111|F:11111 10000 10000 11110 10000 10000 10000|G:01110 10001 10000 10111 10001 10001 01111|H:10001 10001 10001 11111 10001 10001 10001|I:01110 00100 00100 00100 00100 00100 01110|J:00111 00010 00010 00010 00010 10010 01100|K:10001 10010 10100 11000 10100 10010 10001|L:10000 10000 10000 10000 10000 10000 11111|M:10001 11011 10101 10101 10001 10001 10001|N:10001 11001 10101 10011 10001 10001 10001|O:01110 10001 10001 10001 10001 10001 01110|P:11110 10001 10001 11110 10000 10000 10000|Q:01110 10001 10001 10001 10101 10010 01101|R:11110 10001 10001 11110 10100 10010 10001|S:01111 10000 10000 01110 00001 00001 11110|T:11111 00100 00100 00100 00100 00100 00100|U:10001 10001 10001 10001 10001 10001 01110|V:10001 10001 10001 10001 10001 01010 00100|W:10001 10001 10001 10101 10101 11011 10001|X:10001 10001 01010 00100 01010 10001 10001|Y:10001 10001 01010 00100 00100 00100 00100|Z:11111 00001 00010 00100 01000 10000 11111|0:01110 10001 10011 10101 11001 10001 01110|1:00100 01100 00100 00100 00100 00100 01110|2:01110 10001 00001 00010 00100 01000 11111|3:11110 00001 00001 01110 00001 00001 11110|4:00010 00110 01010 10010 11111 00010 00010|5:11111 10000 11110 00001 00001 10001 01110|6:00110 01000 10000 11110 10001 10001 01110|7:11111 00001 00010 00100 01000 01000 01000|8:01110 10001 10001 01110 10001 10001 01110|9:01110 10001 10001 01111 00001 00010 01100';
const FONT5 = Object.fromEntries(GL.split('|').map((g) => [g[0], g.slice(2).split(' ')]));

// ---------- foto ----------
let photoLum = null, bgLum = 1;
try {
  const p = fileURLToPath(U('./avatar.jpg')); await access(p);
  const { data: b } = await sharp(p).flatten({ background: '#ffffff' }).resize(40, 40, { fit: 'cover', position: sharp.strategy.attention }).greyscale().raw().toBuffer({ resolveWithObject: true });
  photoLum = Array.from(b, (v) => v / 255);
  const edge = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (i === 0 || j === 0 || i === 39 || j === 39) edge.push(photoLum[i * 40 + j]);
  edge.sort((a, b) => a - b); bgLum = edge[edge.length >> 1];
} catch { /* sem foto: usa monograma */ }
function photoLevels(th) {
  const out = new Array(1600).fill(0);
  if (photoLum) {
    photoLum.forEach((l, i) => { const m = Math.abs(l - bgLum) > 0.12; out[i] = m ? Math.max(1, Math.min(6, Math.round((th === 'light' ? 1 - l : l) * 6))) : 0; });
  } else {
    const g = FONT5[(cfg.name || 'M')[0].toUpperCase()] || FONT5.M;
    for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r][q] === '1') for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) out[(2 + r * 5 + a) * 40 + 7 + q * 5 + b] = 2 + Math.floor(((r * 5 + a) / 35) * 4);
  }
  return out;
}

// ---------- cartões ----------
async function header(th) {
  const c = newCard(1280, 420, th), t = c.t, r = rng(11);
  let body = '';
  const lv = photoLevels(th), diag = Array.from({ length: 79 }, () => '');
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (lv[y * 40 + x]) diag[x + y] += sq(36 + x * 9, 30 + y * 9, 8, shade(th, lv[y * 40 + x], 7));
  diag.forEach((s, d) => { if (s) body += `<g class="${c.A('fade', 2 + (d / 78) * 24)}">${s}</g>`; });
  const name = (cfg.name || 'DEV').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'DEV';
  const COLS = name.length * 6 - 1 + 12, P = Math.min(26, Math.floor(810 / COLS)), SZ = P - 3, gx = 440 + Math.floor((810 - COLS * P) / 2), gy = 110, GH = 7 * P, startCol = 6;
  const lit = new Set();
  [...name].forEach((ch, i) => FONT5[ch].forEach((row, y) => [...row].forEach((v, x) => { if (v === '1') lit.add(`${startCol + i * 6 + x},${y}`); })));
  body += `<text x="${gx}" y="84" font-size="18" class="s">$ whoami</text>`;
  for (let col = 0; col < COLS; col++) {
    let g = '';
    for (let row = 0; row < 7; row++) { const v = r(); const k = v < 0.55 ? 0 : v < 0.85 ? 1 : 2; g += sq(gx + col * P, gy + row * P, SZ, t.lv[k]); }
    body += `<g class="${c.A('fade', 2 + (col / COLS) * 20)}">${g}</g>`;
  }
  for (const key of lit) { const [col, row] = key.split(',').map(Number); body += sq(gx + col * P, gy + row * P, SZ, row % 3 === 1 ? t.lv[4] : t.lv[3], c.A('fade', 24 + (col / COLS) * 26)); }
  const gw = COLS * P, ry = gy + GH + 52;
  body += `<defs><linearGradient id="sw"><stop offset="0" stop-color="${t.glare}" stop-opacity="0"/><stop offset=".5" stop-color="${t.glare}" stop-opacity=".6"/><stop offset="1" stop-color="${t.glare}" stop-opacity="0"/></linearGradient><clipPath id="gc"><rect x="${gx}" y="${gy}" width="${gw}" height="${GH}"/></clipPath></defs><g clip-path="url(#gc)"><rect class="sw" x="${gx - 220}" y="${gy}" width="220" height="${GH}" fill="url(#sw)"/></g>`;
  body += `<text x="${gx}" y="${ry}" font-size="26" class="b">${esc(cfg.role)}</text>`;
  body += sq(gx, ry + 24, 14, t.lv[3]) + `<text x="${gx + 26}" y="${ry + 37}" font-size="18" class="s">${esc(cfg.location)}</text>`;
  return finish(c, body, `.sw{opacity:0;animation:sw ${CYC}s infinite}@keyframes sw{0%,52%{opacity:0;transform:translateX(0)}54%{opacity:1}74%{opacity:1;transform:translateX(${gw + 220}px)}76%,100%{opacity:0;transform:translateX(${gw + 220}px)}}`);
}

async function about(th) {
  const n = cfg.about.length, RH = 64, y0 = 112, c = newCard(1280, y0 + (n - 1) * RH + 62, th), t = c.t;
  let body = `<text x="40" y="52" font-size="20" class="s">$ git log --graph --oneline</text>`;
  const L = (n - 1) * RH;
  if (n > 1) body += `<path d="M70 ${y0}V${y0 + L}" stroke="${t.lv[3]}" stroke-width="3" fill="none" class="ln" stroke-dasharray="${L}"/>`;
  cfg.about.forEach((a, i) => {
    const y = y0 + i * RH, s = 4 + i * 8;
    body += `<circle cx="70" cy="${y}" r="9" fill="${i === 0 ? t.lv[3] : t.bg}" stroke="${t.lv[3]}" stroke-width="3" class="${c.A('pop', s)}"/>`;
    body += `<g class="${c.A('fade', s)}"><text x="102" y="${y + 6}" font-size="20"><tspan class="b" fill="${t.lv[3]}">${fnv(a.msg)}</tspan><tspan dx="12">${esc(a.msg)}</tspan></text>`;
    body += `<text x="102" y="${y + 30}" font-size="15" class="s">${i === 0 ? `<tspan fill="${t.lv[3]}">(HEAD -&gt; main)</tspan> · ` : ''}${esc(a.date)}</text></g>`;
  });
  return finish(c, body, `.ln{animation:ln ${CYC}s infinite}@keyframes ln{0%,4%{stroke-dashoffset:${L};opacity:1}${4 + n * 8}%{stroke-dashoffset:0}88%{stroke-dashoffset:0;opacity:1}94%,100%{stroke-dashoffset:${L};opacity:0}}`);
}

const ICONS = Object.fromEntries(Object.values(si).filter((x) => x && x.slug).map((x) => [x.slug, x]));
const LINE = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.2 3.2 14.8 0 18M12 3c-3.2 3.2-3.2 14.8 0 18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'
};
const icon = (slug, x, y, size, t) => {
  const i = ICONS[slug];
  if (i) return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${i.path}" fill="${t.text}"/></svg>`;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${t.text}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LINE[slug] || LINE.code}</svg>`;
};

async function stack(th) {
  const items = cfg.stack, rows = Math.ceil(items.length / 8), c = newCard(1280, 80 + rows * 146 + 18, th), t = c.t;
  let body = `<text x="40" y="52" font-size="20" class="s">$ ls ./stack</text>`;
  items.forEach((slug, i) => {
    const x = 64 + (i % 8) * 146, y = 76 + Math.floor(i / 8) * 146, title = (ICONS[slug]?.title || slug).replace(/^GNU /, '');
    body += `<g class="${c.A('flip', 3 + (i / items.length) * 28)}"><rect x="${x}" y="${y}" width="130" height="130" rx="14" fill="${t.lv[0]}" stroke="${t.border}"/>${icon(ICONS[slug] ? slug : 'code', x + 41, y + 24, 48, t)}<text x="${x + 65}" y="${y + 108}" font-size="14" text-anchor="middle">${esc(title)}</text></g>`;
  });
  return finish(c, body);
}

async function stats(th) {
  const c = newCard(630, 350, th), t = c.t;
  const items = [['commits', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  let body = `<text x="32" y="46" font-size="20" class="s">$ gh stats</text>`;
  items.forEach(([label, v], i) => {
    const cx = 63 + i * 126, n = v <= 0 ? 0 : Math.max(1, Math.min(12, Math.round((Math.log10(v + 1) / 4) * 12))), top = 300 - n * 17;
    for (let j = 0; j < n; j++) body += `<rect x="${cx - 32}" y="${300 - (j + 1) * 17 + 3}" width="64" height="14" rx="3" fill="${j === n - 1 ? t.lv[4] : t.lv[1 + Math.floor((j / n) * 3)]}" class="${c.A('drop', 4 + i * 4 + j * 1.5)}"/>`;
    body += `<text x="${cx}" y="${top - 6}" font-size="20" text-anchor="middle" class="b ${c.A('fade', 8 + i * 4 + n * 1.5)}">${v}</text><text x="${cx}" y="326" font-size="15" text-anchor="middle" class="s">${label}</text>`;
  });
  return finish(c, body, '', true);
}

async function languages(th) {
  const c = newCard(630, 350, th), t = c.t;
  const ent = Object.entries(data.languages).sort((a, b) => b[1] - a[1]), tot = ent.reduce((a, e) => a + e[1], 0) || 1;
  const top = ent.slice(0, 4), rest = ent.slice(4).reduce((a, e) => a + e[1], 0);
  const list = top.map(([n, v]) => ({ n, v })); if (rest > 0) list.push({ n: 'Outros', v: rest });
  const raw = list.map((l) => (l.v / tot) * 100), cnt = raw.map(Math.floor);
  raw.map((v, i) => [v - cnt[i], i]).sort((a, b) => b[0] - a[0]).slice(0, 100 - cnt.reduce((a, b) => a + b, 0)).forEach(([, i]) => cnt[i]++);
  const cols = [t.lv[3], t.lv[4], t.lv[2], t.lv[1], t.lv[0]];
  let body = `<text x="32" y="46" font-size="20" class="s">$ cloc --by-file .</text>`, k = 0;
  list.forEach((l, i) => { for (let q = 0; q < cnt[i]; q++, k++) body += sq(40 + (k % 10) * 26, 74 + Math.floor(k / 10) * 26, 22, cols[i], c.A('pop', 2 + (k / 100) * 34), i === list.length - 1 && l.n === 'Outros' ? ` stroke="${t.border}"` : ''); });
  list.forEach((l, i) => { const y = 110 + i * 44; body += sq(334, y - 14, 18, cols[i], '', ` stroke="${t.border}"`) + `<text x="364" y="${y}" font-size="18">${esc(l.n)}</text><text x="590" y="${y}" font-size="18" text-anchor="end" class="s">${raw[i].toFixed(1)}%</text>`; });
  return finish(c, body, '', true);
}

async function streak(th) {
  const c = newCard(1280, 340, th), t = c.t, off = days.length ? new Date(days[0].date + 'T00:00:00Z').getUTCDay() : 0, max = Math.max(1, ...days.map((d) => d.contributionCount));
  let body = `<text x="40" y="46" font-size="20" class="s">$ git log --since="1 year ago" --stat</text>`;
  const cols = {};
  days.forEach((d, i) => { const col = Math.floor((i + off) / 7), row = (i + off) % 7, k = d.contributionCount ? Math.min(4, Math.ceil((d.contributionCount / max) * 4)) : 0; (cols[col] ||= '') + ''; cols[col] += sq(40 + col * 17, 84 + row * 17, 14, t.lv[k]); });
  const nc = Object.keys(cols).length;
  Object.entries(cols).forEach(([col, s]) => { body += `<g class="${c.A('fade', 2 + (col / nc) * 28)}">${s}</g>`; });
  const step = Math.max(1, Math.ceil(longest.len / 24));
  for (let i = longest.s; i <= longest.e; i++) { const col = Math.floor((i + off) / 7), row = (i + off) % 7; body += sq(40 + col * 17, 84 + row * 17, 14, t.lv[4], c.A('fade', 36 + Math.floor((i - longest.s) / step) * 2), ` stroke="${t.text}" stroke-width="1.5"`); }
  body += `<text x="40" y="262" font-size="14" class="s">menos</text>` + [0, 1, 2, 3, 4].map((k) => sq(96 + k * 20, 250, 14, t.lv[k])).join('') + `<text x="206" y="262" font-size="14" class="s">mais</text>`;
  const blocks = [['TOTAL DE CONTRIBUIÇÕES', String(data.total), 'no último ano'], ['SEQUÊNCIA ATUAL', dd(current.len), range(current)], ['MAIOR SEQUÊNCIA', dd(longest.len), range(longest)]];
  blocks.forEach(([l, v, r], i) => { const y = 80 + i * 86; body += `<text x="985" y="${y}" font-size="14" class="s">${l}</text><text x="985" y="${y + 38}" font-size="36" class="b" fill="${t.lv[3]}" style="fill:${t.lv[3]}">${esc(v)}</text><text x="985" y="${y + 62}" font-size="14" class="s">${r}</text>`; });
  return finish(c, body, '', true);
}

async function heading(th) {
  const c = newCard(1280, 80, th);
  return finish(c, `<text x="40" y="50" font-size="22" class="b">$ ls ./projects</text>` + [0, 1, 2, 3, 4].map((k) => sq(1100 + k * 24, 30, 16, c.t.lv[k], c.A('pop', 4 + k * 5))).join(''));
}

async function project(th, p, idx) {
  const c = newCard(630, 210, th), t = c.t;
  let body = `<text x="32" y="56" font-size="26" class="b">${esc(p.repo)}</text>` + [0, 1, 2, 3, 4].map((k) => sq(500 + k * 20, 34, 14, t.lv[k], c.A('pop', 4 + k * 5 + idx * 2))).join('');
  wrap(p.desc, 52).forEach((l, i) => { body += `<text x="32" y="${96 + i * 26}" font-size="17" class="s">${esc(l)}</text>`; });
  body += `<circle cx="40" cy="176" r="7" fill="${t.lv[3]}"/><text x="58" y="182" font-size="16">${esc(p.lang || '')}</text>`;
  let x = 58 + (p.lang || '').length * 9.6 + 26;
  for (const tag of p.tags || []) { const w = tag.length * 8.4 + 22; body += `<rect x="${x}" y="160" width="${w}" height="28" rx="14" fill="none" stroke="${t.border}"/><text x="${x + w / 2}" y="179" font-size="14" text-anchor="middle" class="s">${esc(tag)}</text>`; x += w + 8; }
  return finish(c, `<g class="${c.A('fade', 4 + idx * 4)}">${body}</g>`);
}

async function link(th, l, idx) {
  const c = newCard(300, 90, th), t = c.t;
  return finish(c, `<g class="${c.A('fade', 3 + idx * 5)}">${icon(l.icon, 28, 27, 36, t)}<text x="82" y="54" font-size="22" class="b">${esc(l.label)}</text></g>` + [0, 1, 2].map((k) => sq(240 + k * 16, 38, 11, t.lv[k + 1], c.A('pop', 10 + k * 4 + idx * 3))).join(''));
}

async function footer(th) {
  const c = newCard(1280, 170, th), t = c.t, W = 22 * 15.6 + 6;
  let body = `<text x="40" y="58" font-size="26">$ git push origin main</text><rect class="cv" x="36" y="30" width="${W}" height="40" fill="${t.bg}"/>`;
  for (let i = 0; i < 40; i++) body += sq(40 + i * 22, 88, 16, t.lv[0], '', ` stroke="${t.border}"`) + sq(40 + i * 22, 88, 16, t.lv[i < 34 ? 3 : 4], c.A('fade', 22 + i));
  body += `<text x="940" y="102" font-size="16" class="s">40/40</text><text x="40" y="146" font-size="20" class="b ${c.A('fade', 66)}" style="fill:${t.lv[3]}">Everything up-to-date</text>`;
  return finish(c, body, `.cv{transform:scaleX(0);animation:cv ${CYC}s infinite;transform-box:fill-box;transform-origin:right center}@keyframes cv{0%,3%{transform:scaleX(1)}18%,93%{transform:scaleX(0)}94%,100%{transform:scaleX(1)}}`);
}

// ---------- gerar ----------
await mkdir(U('./cards/'), { recursive: true });
const jobs = [['header', header], ['about', about], ['stack', stack], ['stats', stats], ['languages', languages], ['streak', streak], ['heading', heading], ['footer', footer]];
cfg.projects.forEach((p, i) => jobs.push([`proj-${i}`, (th) => project(th, p, i)]));
cfg.links.forEach((l, i) => jobs.push([`link-${i}`, (th) => link(th, l, i)]));
for (const [name, fn] of jobs) for (const th of ['light', 'dark']) await writeFile(U(`./cards/${name}-${th}.svg`), await fn(th));

const pic = (name, alt, w) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`;
const row = (...x) => `<p align="center">${x.join('')}</p>`;
const pw = cfg.links.length ? Math.floor(96 / cfg.links.length) : 23;
const md = [
  row(pic('header', `${cfg.name}: ${cfg.role}`, '100%')),
  row(pic('about', 'Sobre mim, em formato de git log', '100%')),
  row(pic('stack', 'Tecnologias que eu uso', '100%')),
  row(pic('stats', 'Estatísticas do GitHub', '49%'), pic('languages', 'Linguagens mais usadas', '49%')),
  row(pic('streak', 'Contribuições no último ano e sequências', '100%')),
  row(pic('heading', 'Projetos em destaque', '100%')),
  ...Array.from({ length: Math.ceil(cfg.projects.length / 2) }, (_, i) => row(...cfg.projects.slice(i * 2, i * 2 + 2).map((p, j) => `<a href="https://github.com/${cfg.username}/${p.repo}">${pic(`proj-${i * 2 + j}`, `Projeto ${p.repo}: ${p.desc}`, '49%')}</a>`))),
  row(...cfg.links.map((l, i) => `<a href="${esc(l.url)}">${pic(`link-${i}`, l.label, pw + '%')}</a>`)),
  row(pic('footer', 'git push origin main: Everything up-to-date', '100%'))
].join('\n\n') + '\n';
await writeFile(U('../README.md'), md);
console.log(`Gerado: ${jobs.length * 2} cartões${sample ? ' (dados de exemplo)' : ''}.`);
