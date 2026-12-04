// Word Wiz backend as a sound collider. The 3D demo beside the Word Wiz card.
//
// One loop, three sentences. For each one:
//   1. g2p: the written words melt into the sounds they should make (IPA).
//   2. The kid's voice streams in through four rings (the backend's four ML
//      models) and condenses into the sounds it actually heard.
//   3. The aligner fires each heard sound up into its expected sound. A match
//      annihilates in a green burst. A miss sticks, wobbles and glows.
//   4. Each stuck sound sends its charge back up into the exact letters that
//      spell it (the formatter's grapheme lookup: "ow" in brown, "ou" in out),
//      staining them.
//   5. The feedback rules print their verdict and the feedback snaps in whole
//      (rules, not GPT, so it is instant). Then TTS and GPT run side by side:
//      a waveform streams under the feedback while GPT streams the next
//      sentence token by token, written around the sound still missed.
//
// What is real: the IPA per word (eng_to_ipa / CMUdict), the grapheme each
// missed sound stains (_PHONEME_TO_GRAPHEMES in the backend's
// phoneme_feedback_formatter.py), and the feedback each reading gets, which
// follows generate_feedback: a word with MIN_FOCUS_ERRORS (3) wrong sounds is
// named with its letters, one sound wrong in MIN_PATTERN_WORDS (3) words is
// named as a pattern, and a sentence PER of PRAISE_PER (0.2) or less with no
// such mistake is praised. Sentence one and its reading are model.ts's
// "The dog ran." read as "The dog was." (src/anatomy/soundsorter/model.ts).
// The other two readings are illustrative.
//
// Cost: three draw calls. Every glyph is one instance of a single instanced
// quad that samples one canvas atlas. Every particle is one Points cloud.
// Rings and alignment ties are one LineSegments. The whole animation is a pure
// function of time, so nothing is integrated or allocated per frame.

import * as THREE from 'three';
import { PROJECTS } from '../data/projects.js';

// ── Palette (/bp/ tokens, converted to linear once) ──────────────────────────
const HEX = ['#f4f0e8', '#57d36a', '#c7ee5e', '#ec9576', '#e63b6d', '#9b8cff', '#9a958b', '#6f6b62'];
const CREAM = 0, GREEN = 1, LIME = 2, CORAL = 3, MAGENTA = 4, VIOLET = 5, DIM = 6, DIM2 = 7;
const PAL = new Float32Array(HEX.length * 3);
HEX.forEach((hex, i) => {
  const c = new THREE.Color(hex);
  PAL[i * 3] = c.r; PAL[i * 3 + 1] = c.g; PAL[i * 3 + 2] = c.b;
});

// ── The readings ─────────────────────────────────────────────────────────────
// words: [text, [[ipa, letter indices that spell it], ...]]. heard: what the
// aligner lined up against each sound box, in order. focus: the box the rule
// names (gets the one magenta lock). target: the sound GPT writes the next
// sentence around (null after praise: nothing left to target).
const SENTENCES = [
  {
    // model.ts WORDS + READINGS[3]: "ran" has 3 wrong sounds, so it is a clear
    // mistake and its first wrong sound, r, is named with its letter.
    words: [
      ['the', [['ð', [0, 1]], ['ə', [2]]]],
      ['dog', [['d', [0]], ['ɔ', [1]], ['g', [2]]]],
      ['ran.', [['r', [0]], ['æ', [1]], ['n', [2]]]],
    ],
    heard: ['ð', 'ə', 'd', 'ɔ', 'g', 'w', 'ɑ', 'z'],
    focus: 5,
    rule: 'errors(ran) = 3 >= 3, focus /r/',
    feedback: 'in the word ‘ran’, the letters ‘r’ make the ‘r’ sound.',
    target: 'r',
  },
  {
    // r is read right now. /aʊ/ comes out as /oʊ/ in three words: no word has
    // 3 errors, so the pattern branch names the sound and all three words.
    words: [
      ['the', [['ð', [0, 1]], ['ə', [2]]]],
      ['brown', [['b', [0]], ['r', [1]], ['aʊ', [2, 3]], ['n', [4]]]],
      ['cow', [['k', [0]], ['aʊ', [1, 2]]]],
      ['ran', [['r', [0]], ['æ', [1]], ['n', [2]]]],
      ['out.', [['aʊ', [0, 1]], ['t', [2]]]],
    ],
    heard: ['ð', 'ə', 'b', 'r', 'oʊ', 'n', 'k', 'oʊ', 'r', 'æ', 'n', 'oʊ', 't'],
    focus: -1,
    rule: '/aʊ/ wrong in 3 words >= 3',
    feedback: 'watch the ‘ow’ sound in ‘brown’, ‘cow’, and ‘out’.',
    target: 'aʊ',
  },
  {
    // Written around /aʊ/. Read clean: PER 0, so "great job!".
    words: [
      ['a', [['ə', [0]]]],
      ['loud', [['l', [0]], ['aʊ', [1, 2]], ['d', [3]]]],
      ['owl', [['aʊ', [0, 1]], ['l', [2]]]],
      ['sat', [['s', [0]], ['æ', [1]], ['t', [2]]]],
      ['down.', [['d', [0]], ['aʊ', [1, 2]], ['n', [3]]]],
    ],
    heard: ['ə', 'l', 'aʊ', 'd', 'aʊ', 'l', 's', 'æ', 't', 'd', 'aʊ', 'n'],
    focus: -1,
    rule: 'per = 0/12 <= 0.2',
    feedback: 'great job!',
    target: null,
  },
];

const LABELS = { g2p: 'g2p', expected: 'expected', heard: 'heard', models: '4 models', tts: 'tts', gpt: 'gpt' };

// ── Layout (group-local units) ───────────────────────────────────────────────
const CX = -0.55;                 // sentence centre; the card owns the right half
const Y_TEXT = 2.72, Y_EXP = 1.62, Y_LODGE = 1.31, Y_HEARD = 0.5;
const Y_RULE = 1.0, Y_FEED = 0.64, FEED_LH = 0.3;
const RING_Y = 0.0, RING_X = [-3.78, -3.53, -3.28, -3.03], RING_R = 0.2, RING_SEG = 28;
const SRC_X = -4.45, RING_EXIT = -2.85;
const FS_TEXT = 0.5, FS_IPA = 0.42, FS_RULE = 0.17, FS_FEED = 0.22, FS_LABEL = 0.13;
const BOX_MIN = 0.3, GAP = 0.2, FEED_MAX = 4.4;

// ── Timing (seconds into a sentence) ─────────────────────────────────────────
const DIS0 = 0.45, DIS_DUR = 0.9;
const VOICE0 = 1.75;
const IMP0 = 3.9, IMP_STEP = 0.1, FLIGHT = 0.34;
const STAIN_DUR = 0.5;
const RULE_CPS = 0.016, GPT_TOKEN = 0.2;

// ── Atlas ────────────────────────────────────────────────────────────────────
const CELL = 128, FPX = 84, BASE = 90, COLS = 16, NPTS = 40;
const CU = (BASE - CELL / 2) / FPX;   // baseline → quad centre, in em
const QUAD = CELL / FPX;              // quad side, in em
const DFONT = `600 ${FPX}px 'Bricolage Grotesque', sans-serif`;
const MFONT = `500 ${FPX}px 'JetBrains Mono', monospace`;

// ── Particles ────────────────────────────────────────────────────────────────
const P_MAX = 2000, PF = 16;
const P_DIS = 1, P_VOICE = 2, P_SPARK = 3, P_ORBIT = 4, P_EXIT = 5, P_TTS = 6, P_GPT = 7;
const G_MAX = 360;
const TIE_MAX = 16;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { const x = clamp01(v); return x * x * (3 - 2 * x); };
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
const easeOut = (v) => 1 - Math.pow(1 - v, 3);
const easeOutBack = (v) => { const c = 1.9; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); };
// 0 → 1 → 0 over [a, b] with soft edges
const windowed = (s, a, b, edge = 0.2) => Math.min(smooth((s - a) / edge), smooth((b - s) / edge));

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectKeys() {
  const keys = new Set(['solid', 'ring']);
  const add = (font, str) => { for (const ch of str) if (ch !== ' ') keys.add(font + ch); };
  for (const S of SENTENCES) {
    for (const [text, boxes] of S.words) {
      add('d', text);
      for (const [ipa] of boxes) keys.add('m' + ipa);
    }
    for (const h of S.heard) keys.add('m' + h);
    add('m', S.rule);
    add('d', S.feedback);
  }
  Object.values(LABELS).forEach((l) => add('m', l));
  return [...keys];
}

function createAtlas() {
  const keys = collectKeys();
  const rows = Math.ceil(keys.length / COLS);
  const canvas = document.createElement('canvas');
  canvas.width = COLS * CELL;
  canvas.height = rows * CELL;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  const cells = new Map();
  keys.forEach((key, i) => {
    const x0 = (i % COLS) * CELL, y0 = Math.floor(i / COLS) * CELL;
    const W = canvas.width, H = canvas.height;
    const inset = key === 'solid' ? 32 : 0;
    cells.set(key, {
      key, x0, y0, adv: 0.6, n: 0, pts: new Float32Array(NPTS * 2),
      uv: [(x0 + inset) / W, 1 - (y0 + CELL - inset) / H, (CELL - inset * 2) / W, (CELL - inset * 2) / H],
    });
  });
  const atlas = { keys, canvas, ctx, tex, cells, space: { d: 0.25, m: 0.6 } };
  paintAtlas(atlas);
  return atlas;
}

// Draw every glyph white on clear, measure advances, and sample each glyph's
// ink into up to NPTS points (em units from the quad centre) for particles.
function paintAtlas(A) {
  const { ctx, canvas, cells } = A;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const cell of cells.values()) {
    if (cell.key === 'solid') {
      ctx.fillRect(cell.x0 + 8, cell.y0 + 8, CELL - 16, CELL - 16);
      cell.adv = 1;
      continue;
    }
    if (cell.key === 'ring') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cell.x0 + CELL / 2, cell.y0 + CELL / 2, CELL / 2 - 8, 0, Math.PI * 2);
      ctx.stroke();
      cell.adv = 1;
      continue;
    }
    ctx.font = cell.key[0] === 'd' ? DFONT : MFONT;
    const tok = cell.key.slice(1);
    ctx.fillText(tok, cell.x0 + CELL / 2, cell.y0 + BASE);
    cell.adv = ctx.measureText(tok).width / FPX;
  }
  ctx.font = DFONT; A.space.d = ctx.measureText(' ').width / FPX;
  ctx.font = MFONT; A.space.m = ctx.measureText(' ').width / FPX;

  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const W = canvas.width;
  const tmp = [];
  for (const cell of cells.values()) {
    if (cell.key === 'solid' || cell.key === 'ring') continue;
    tmp.length = 0;
    for (let py = cell.y0 + 1; py < cell.y0 + CELL; py += 3) {
      for (let px = cell.x0 + 1; px < cell.x0 + CELL; px += 3) {
        if (data[(py * W + px) * 4 + 3] > 150) tmp.push(px, py);
      }
    }
    const total = tmp.length / 2;
    const n = Math.min(NPTS, total);
    const rnd = mulberry(cell.key.charCodeAt(1) * 131 + cell.key.length);
    const off = Math.floor(rnd() * Math.max(1, total));
    for (let q = 0; q < n; q++) {
      const j = (Math.floor((q * total) / n) + off) % total;
      cell.pts[q * 2] = (tmp[j * 2] - (cell.x0 + CELL / 2)) / FPX;
      cell.pts[q * 2 + 1] = ((cell.y0 + CELL / 2) - tmp[j * 2 + 1]) / FPX;
    }
    cell.n = n;
  }
  A.tex.needsUpdate = true;
}

const cellOf = (A, key) => A.cells.get(key) || A.cells.get('solid');

// Lay out a string as glyph placements: [{ cell, x (centre), y (baseline), fs }].
function makeRun(A, font, str, fs, x, y, align = 'left') {
  const out = [];
  let w = 0;
  for (const ch of str) w += (ch === ' ' ? A.space[font] : cellOf(A, font + ch).adv) * fs;
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  for (const ch of str) {
    if (ch === ' ') { cx += A.space[font] * fs; continue; }
    const cell = cellOf(A, font + ch);
    const a = cell.adv * fs;
    out.push({ cell, x: cx + a / 2, y, fs, w: a });
    cx += a;
  }
  out.width = w;
  return out;
}

function runWidth(A, font, str, fs) {
  let w = 0;
  for (const ch of str) w += (ch === ' ' ? A.space[font] : cellOf(A, font + ch).adv) * fs;
  return w;
}

// World point q of a glyph's ink (q wraps). Writes into out[0..1].
function inkPoint(cell, q, x, baseline, fs, out) {
  if (!cell.n) { out[0] = x; out[1] = baseline + CU * fs; return out; }
  const j = (q % cell.n) * 2;
  out[0] = x + cell.pts[j] * fs;
  out[1] = baseline + CU * fs + cell.pts[j + 1] * fs;
  return out;
}

// ── Per-sentence layout: positions, timings, glyph lists ─────────────────────
function layoutSentence(A, S, si) {
  const L = { si, S, letters: [], boxes: [], words: [], miss: [], T: {}, parts: new Float32Array(P_MAX * PF), pCount: 0 };
  const cols = S.words.map(([text, boxes]) => {
    const tw = runWidth(A, 'd', text, FS_TEXT);
    const bws = boxes.map(([ipa]) => Math.max(BOX_MIN, cellOf(A, 'm' + ipa).adv * FS_IPA + 0.08));
    const bw = bws.reduce((a, b) => a + b, 0);
    return { text, boxes, tw, bws, bw, w: Math.max(tw, bw) };
  });
  const W = cols.reduce((a, c) => a + c.w, 0) + GAP * (cols.length - 1);
  let cx = CX - W / 2;
  L.x0 = cx;
  L.x1 = cx + W;
  let k = 0;
  cols.forEach((col, wi) => {
    const mid = cx + col.w / 2;
    const first = L.letters.length;
    let lx = mid - col.tw / 2;
    for (const ch of col.text) {
      const cell = cellOf(A, 'd' + ch);
      const a = cell.adv * FS_TEXT;
      L.letters.push({ cell, x: lx + a / 2, w: a, word: wi, box: -1, idx: L.letters.length, inWord: L.letters.length - first, finalCol: CREAM, resolveT: 1e9, focusT: 0 });
      lx += a;
    }
    let bx = mid - col.bw / 2;
    const wordBoxes = [];
    col.boxes.forEach(([ipa, li], bi) => {
      const x = bx + col.bws[bi] / 2;
      bx += col.bws[bi];
      const letters = li.map((j) => first + j);
      letters.forEach((j) => { L.letters[j].box = k; });
      const heard = S.heard[k];
      const b = { k, ipa, heard, x, word: wi, inWord: bi, letters, match: heard === ipa, cell: cellOf(A, 'm' + ipa), heardCell: cellOf(A, 'm' + heard) };
      L.boxes.push(b);
      wordBoxes.push(b);
      k++;
    });
    L.words.push({ first, last: L.letters.length - 1, boxes: wordBoxes });
    cx += col.w + GAP;
  });

  // Timings
  const T = L.T;
  let lastVoice = 0;
  L.boxes.forEach((b) => {
    b.disT = DIS0 + b.word * 0.16 + b.inWord * 0.05;
    b.expT = b.disT + DIS_DUR;
    b.voiceT = VOICE0 + b.k * 0.075;
    b.travel = 0.75 + 0.1 * Math.max(0, b.x - RING_EXIT);
    b.heardT = b.voiceT + b.travel + 0.12;
    b.impT = IMP0 + b.k * IMP_STEP;
    lastVoice = Math.max(lastVoice, b.heardT);
    // letters' centre and span, for ties and underlines
    let lo = 1e9, hi = -1e9;
    b.letters.forEach((j) => { const le = L.letters[j]; lo = Math.min(lo, le.x - le.w / 2); hi = Math.max(hi, le.x + le.w / 2); });
    b.lx = (lo + hi) / 2;
    b.lw = hi - lo;
  });
  T.lastVoice = lastVoice;
  T.lastImp = IMP0 + (L.boxes.length - 1) * IMP_STEP;
  L.miss = L.boxes.filter((b) => !b.match);
  T.stain0 = T.lastImp + 0.4;
  L.miss.forEach((b, j) => { b.stainT = T.stain0 + j * 0.18; b.stainArr = b.stainT + STAIN_DUR; });
  T.stainEnd = L.miss.length ? L.miss[L.miss.length - 1].stainArr : T.lastImp + 0.25;
  T.rule0 = T.stainEnd + 0.2;
  T.focus0 = T.rule0 + [...S.rule].length * RULE_CPS + 0.05;
  T.feed0 = T.rule0 + [...S.rule].length * RULE_CPS + 0.3;
  T.tts0 = T.feed0 + 0.45;
  T.ttsDur = 0.5 + 0.028 * [...S.feedback].length;
  T.exit0 = T.feed0 + 0.75;
  T.gpt0 = T.exit0 + 0.5;

  // Word and letter resolution: a clean word lights green when its last sound
  // annihilates; a word with a miss gets its stained letters coral on arrival.
  L.words.forEach((w) => {
    w.ghostT = w.boxes[0].disT + 0.05;
    const bad = w.boxes.filter((b) => !b.match);
    if (!bad.length) {
      const t = Math.max(...w.boxes.map((b) => b.impT)) + 0.03;
      for (let j = w.first; j <= w.last; j++) { L.letters[j].finalCol = GREEN; L.letters[j].resolveT = t; }
    } else {
      const t = Math.min(...bad.map((b) => b.stainArr));
      for (let j = w.first; j <= w.last; j++) {
        const le = L.letters[j];
        const b = le.box >= 0 ? L.boxes[le.box] : null;
        if (b && !b.match) { le.finalCol = CORAL; le.resolveT = b.stainArr; } else { le.finalCol = CREAM; le.resolveT = t; }
      }
    }
  });
  if (S.focus >= 0) L.boxes[S.focus].letters.forEach((j) => { L.letters[j].focusT = T.focus0; });

  // Rule readout and feedback
  L.rule = makeRun(A, 'm', S.rule, FS_RULE, CX, Y_RULE, 'center');
  L.rule.forEach((gl, i) => { gl.t = T.rule0 + i * RULE_CPS; });
  // Balanced wrap: as many lines as FEED_MAX needs, each about the same width.
  const total = runWidth(A, 'd', S.feedback, FS_FEED);
  const maxW = total / Math.ceil(total / FEED_MAX) + 0.3;
  const lines = [];
  let line = '';
  for (const word of S.feedback.split(' ')) {
    const test = line ? line + ' ' + word : word;
    if (line && runWidth(A, 'd', test, FS_FEED) > maxW) { lines.push(line); line = word; } else line = test;
  }
  lines.push(line);
  L.feed = [];
  let fx0 = 1e9, fx1 = -1e9;
  lines.forEach((ln, li) => {
    const run = makeRun(A, 'd', ln, FS_FEED, CX, Y_FEED - li * FEED_LH, 'center');
    run.forEach((gl) => { L.feed.push(gl); fx0 = Math.min(fx0, gl.x - gl.w / 2); fx1 = Math.max(fx1, gl.x + gl.w / 2); });
  });
  L.feed.forEach((gl) => { gl.t = T.feed0 + ((gl.x - fx0) / Math.max(0.01, fx1 - fx0)) * 0.22 + (Y_FEED - gl.y) * 0.3; });
  L.fx0 = fx0;
  L.fx1 = fx1;
  L.yTts = Y_FEED - (lines.length - 1) * FEED_LH - 0.24;

  // Labels: [run, t0, t1]
  const ringMid = (RING_X[0] + RING_X[3]) / 2;
  L.labels = [
    [makeRun(A, 'm', LABELS.g2p, FS_LABEL, L.x0 - 0.14, (Y_TEXT + Y_EXP) / 2 + 0.12, 'right'), DIS0, VOICE0 + 0.6],
    [makeRun(A, 'm', LABELS.expected, FS_LABEL, L.x0 - 0.14, Y_EXP + 0.07, 'right'), DIS0 + 0.6, T.rule0],
    [makeRun(A, 'm', LABELS.heard, FS_LABEL, L.x0 - 0.14, Y_HEARD + 0.07, 'right'), VOICE0 + 0.5, T.lastImp + 0.2],
    [makeRun(A, 'm', LABELS.models, FS_LABEL, ringMid, RING_Y - RING_R - 0.2, 'center'), VOICE0 - 0.3, T.lastVoice + 0.3],
  ];
  return L;
}

// Second pass, once every sentence is laid out: the GPT stream writes the
// next sentence into this one's tail, then particles are generated.
function linkSentence(A, L, N) {
  const T = L.T, S = L.S;
  L.next = N;
  L.gpt = N.letters.map((le) => ({
    le,
    t: T.gpt0 + le.word * GPT_TOKEN + le.inWord * 0.022,
  }));
  L.gptLines = [];
  if (S.target) {
    N.boxes.filter((b) => b.ipa === S.target).forEach((b) => {
      L.gptLines.push({ x: b.lx, w: b.lw, t: T.gpt0 + b.word * GPT_TOKEN + 0.05 });
    });
  }
  T.gptEnd = T.gpt0 + N.words.length * GPT_TOKEN + 0.25;
  T.fade0 = Math.max(T.gptEnd, T.tts0 + T.ttsDur) + 0.35;
  T.cool0 = T.fade0 + 0.1;
  T.dur = T.cool0 + 0.8;
  L.labels.push([makeRun(A, 'm', LABELS.gpt, FS_LABEL, N.x0 - 0.14, Y_TEXT + 0.1, 'right'), T.gpt0 - 0.1, T.cool0 + 0.3]);
  L.labels[4][2] = T.fade0 + 0.2;
  buildParticles(L);
}

function buildParticles(L) {
  const P = L.parts, T = L.T;
  const rnd = mulberry(7919 * (L.si + 1));
  const r = (a, b) => a + (b - a) * rnd();
  const pt = [0, 0], pt2 = [0, 0];
  let n = 0;
  const push = (type, t0, dur, x0, y0, z0, x1, y1, z1, a, b, c, col, size, seed, extra) => {
    if (n >= P_MAX) return;
    const o = n * PF;
    P[o] = type; P[o + 1] = t0; P[o + 2] = dur;
    P[o + 3] = x0; P[o + 4] = y0; P[o + 5] = z0;
    P[o + 6] = x1; P[o + 7] = y1; P[o + 8] = z1;
    P[o + 9] = a; P[o + 10] = b; P[o + 11] = c;
    P[o + 12] = col; P[o + 13] = size; P[o + 14] = seed; P[o + 15] = extra;
    n++;
  };

  for (const b of L.boxes) {
    // 1. g2p: letters melt down into the expected sound
    for (let q = 0; q < 34; q++) {
      const le = L.letters[b.letters[q % b.letters.length]];
      inkPoint(le.cell, q * 3 + 1, le.x, Y_TEXT, FS_TEXT, pt);
      inkPoint(b.cell, q, b.x, Y_EXP, FS_IPA, pt2);
      const t0 = b.disT + r(0, 0.16);
      const dur = DIS_DUR * r(0.7, 0.95) - (t0 - b.disT) * 0.5;
      push(P_DIS, t0, dur, pt[0], pt[1], 0, pt2[0], pt2[1], 0,
        (pt[0] + pt2[0]) / 2 + r(-0.3, 0.3), (pt[1] + pt2[1]) / 2 + r(-0.1, 0.2), r(0.15, 0.6),
        CREAM, r(0.05, 0.075), rnd(), 0);
    }
    // 2. voice: helix through the four rings, then peel up into the heard sound
    for (let q = 0; q < 30; q++) {
      inkPoint(b.heardCell, q, b.x, Y_HEARD, FS_IPA, pt2);
      const t0 = b.voiceT + r(0, 0.12);
      push(P_VOICE, t0, b.travel * r(0.85, 1.0), SRC_X + r(-0.3, 0), RING_Y, 0, pt2[0], pt2[1], 0,
        RING_EXIT + (pt2[0] - RING_EXIT) * r(0.55, 0.85), RING_Y + r(-0.05, 0.05), r(0, 0.25),
        LIME, r(0.05, 0.075), rnd(), 0);
    }
    // 3. collision sparks
    const cy = Y_EXP + 0.1;
    const nSpark = b.match ? 26 : 18;
    for (let q = 0; q < nSpark; q++) {
      const ang = r(0, Math.PI * 2), sp = b.match ? r(1.6, 3.4) : r(0.9, 2.0);
      push(P_SPARK, b.impT + r(0, 0.03), r(0.45, 0.85), b.x, cy, 0.02, 0, 0, 0,
        Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8 + (b.match ? 0.3 : 0), r(-0.6, 0.9) * sp,
        b.match ? GREEN : q % 3 === 0 ? LIME : CORAL, r(0.06, 0.11), rnd(), 0);
    }
    // 4. a miss: charge orbits the stuck pair, then flies up into its letters
    if (!b.match) {
      for (let q = 0; q < 18; q++) {
        const le = L.letters[b.letters[q % b.letters.length]];
        inkPoint(le.cell, q * 5 + 2, le.x, Y_TEXT, FS_TEXT, pt);
        push(P_ORBIT, b.impT, STAIN_DUR * r(0.8, 1.0), b.x + 0.06, Y_EXP - 0.02, 0, pt[0], pt[1], 0,
          0, 0, 0, CORAL, r(0.06, 0.09), rnd(), b.stainT + r(0, 0.08));
      }
    }
  }
  // 5. exit: the old sentence lifts off as dust in its final colours
  for (const le of L.letters) {
    const col = le.focusT ? MAGENTA : le.finalCol;
    for (let q = 0; q < 7; q++) {
      inkPoint(le.cell, q * 6 + 3, le.x, Y_TEXT, FS_TEXT, pt);
      push(P_EXIT, T.exit0 + le.idx * 0.012 + r(0, 0.1), r(0.5, 0.9), pt[0], pt[1], 0, 0, 0, 0,
        r(-0.25, 0.25), r(0.35, 0.9), r(-0.2, 0.5), col, r(0.05, 0.075), rnd(), 0);
    }
  }
  // 6. tts: no waveform line (Bruce cut it); the playhead lifting each
  // letter of the feedback is what shows it being spoken.
  // 7. gpt: violet motes converge into each streamed letter
  for (const g of L.gpt) {
    for (let q = 0; q < 5; q++) {
      inkPoint(g.le.cell, q * 7, g.le.x, Y_TEXT, FS_TEXT, pt);
      push(P_GPT, g.t - 0.3, 0.3, pt[0] + r(-0.45, 0.45), pt[1] + r(0.3, 0.75), r(0, 0.4), pt[0], pt[1], 0,
        0, 0, 0, VIOLET, r(0.05, 0.07), rnd(), 0);
    }
  }
  L.pCount = n;
}

// ── Shaders ──────────────────────────────────────────────────────────────────
const GLYPH_VS = /* glsl */ `
attribute vec3 aPos;
attribute vec2 aScale;
attribute float aRot;
attribute vec4 aUV;
attribute vec4 aCol;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec2 p = position.xy * aScale;
  float c = cos(aRot), s = sin(aRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aPos + vec3(p, 0.0), 1.0);
  vUv = aUV.xy + uv * aUV.zw;
  vCol = aCol;
}`;
const GLYPH_FS = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float a = texture2D(uMap, vUv).a * vCol.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
  #include <colorspace_fragment>
}`;
const POINT_VS = /* glsl */ `
uniform float uScale;
attribute vec4 aColor;
attribute float aSize;
varying vec4 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vColor = aColor;
}`;
const POINT_FS = /* glsl */ `
varying vec4 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(0.5, 0.28, r));
  #include <colorspace_fragment>
}`;

// ── Builder ──────────────────────────────────────────────────────────────────
export function buildReader(pos) {
  const readerProj = PROJECTS.find((p) => p.id === 'reader');
  const g = new THREE.Group();
  g.position.set(...(pos ?? readerProj.pos));
  // stage frames the piece in the left half of the screen; inner shakes on
  // impact. g itself stays put so tune mode can drag it.
  const stage = new THREE.Group();
  stage.position.set(0.3, -0.6, 0);
  stage.scale.setScalar(0.95);
  g.add(stage);
  const inner = new THREE.Group();
  stage.add(inner);

  const atlas = createAtlas();
  let layouts = [];
  let LOOP = 1;
  const relayout = () => {
    layouts = SENTENCES.map((S, i) => layoutSentence(atlas, S, i));
    layouts.forEach((L, i) => linkSentence(atlas, L, layouts[(i + 1) % layouts.length]));
    LOOP = layouts.reduce((a, L) => a + L.T.dur, 0);
    lastSi = -1;
  };
  let lastSi = -1;
  relayout();
  // Canvas text needs the web fonts loaded explicitly (IPA lives in the
  // latin-ext subset). Repaint and re-measure once they arrive.
  if (typeof document !== 'undefined' && document.fonts?.load) {
    Promise.all([
      document.fonts.load(DFONT, 'abcdefghijklmnopqrstuvwxyz‘’.,!'),
      document.fonts.load(MFONT, 'abcdefghijklmnopqrstuvwxyz0123456789ðəɔæɑʊ/()=<>,'),
    ]).then(() => { paintAtlas(atlas); relayout(); }).catch(() => {});
  }

  // Glyphs: one instanced quad
  const plane = new THREE.PlaneGeometry(1, 1);
  const glyphGeo = new THREE.InstancedBufferGeometry();
  glyphGeo.index = plane.index;
  glyphGeo.setAttribute('position', plane.getAttribute('position'));
  glyphGeo.setAttribute('uv', plane.getAttribute('uv'));
  const gPos = new Float32Array(G_MAX * 3), gScale = new Float32Array(G_MAX * 2), gRot = new Float32Array(G_MAX);
  const gUV = new Float32Array(G_MAX * 4), gCol = new Float32Array(G_MAX * 4);
  const gAttrs = [
    ['aPos', gPos, 3], ['aScale', gScale, 2], ['aRot', gRot, 1], ['aUV', gUV, 4], ['aCol', gCol, 4],
  ].map(([name, arr, size]) => {
    const at = new THREE.InstancedBufferAttribute(arr, size);
    at.setUsage(THREE.DynamicDrawUsage);
    glyphGeo.setAttribute(name, at);
    return at;
  });
  glyphGeo.instanceCount = 0;
  const glyphMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: atlas.tex } },
    vertexShader: GLYPH_VS,
    fragmentShader: GLYPH_FS,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glyphs = new THREE.Mesh(glyphGeo, glyphMat);
  glyphs.frustumCulled = false;
  glyphs.renderOrder = 2;
  inner.add(glyphs);

  // Particles: one Points cloud
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(P_MAX * 3), pCol = new Float32Array(P_MAX * 4), pSize = new Float32Array(P_MAX);
  const pPosAt = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage);
  const pColAt = new THREE.BufferAttribute(pCol, 4).setUsage(THREE.DynamicDrawUsage);
  const pSizeAt = new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', pPosAt);
  pGeo.setAttribute('aColor', pColAt);
  pGeo.setAttribute('aSize', pSizeAt);
  const pMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 } },
    vertexShader: POINT_VS,
    fragmentShader: POINT_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  const bufSize = new THREE.Vector2();
  points.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(bufSize);
    pMat.uniforms.uScale.value = bufSize.y / (2 * Math.tan(((camera.fov ?? 45) * Math.PI) / 360));
  };
  inner.add(points);

  // Lines: four rings (the models) and the letter→sound alignment ties
  const RING_VERTS = RING_SEG * 2;
  const nLineVerts = RING_X.length * RING_VERTS + TIE_MAX * 2;
  const lPos = new Float32Array(nLineVerts * 3), lCol = new Float32Array(nLineVerts * 3);
  const TILT = 0.55;
  RING_X.forEach((rx, ri) => {
    for (let sgi = 0; sgi < RING_SEG; sgi++) {
      for (let e = 0; e < 2; e++) {
        const a = ((sgi + e) / RING_SEG) * Math.PI * 2;
        const v = (ri * RING_VERTS + sgi * 2 + e) * 3;
        const zz = Math.sin(a) * RING_R;
        lPos[v] = rx + zz * Math.sin(TILT);
        lPos[v + 1] = RING_Y + Math.cos(a) * RING_R;
        lPos[v + 2] = zz * Math.cos(TILT);
      }
    }
  });
  const lGeo = new THREE.BufferGeometry();
  const lPosAt = new THREE.BufferAttribute(lPos, 3).setUsage(THREE.DynamicDrawUsage);
  const lColAt = new THREE.BufferAttribute(lCol, 3).setUsage(THREE.DynamicDrawUsage);
  lGeo.setAttribute('position', lPosAt);
  lGeo.setAttribute('color', lColAt);
  const lines = new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  lines.frustumCulled = false;
  lines.renderOrder = 1;
  inner.add(lines);
  const TIE0 = RING_X.length * RING_VERTS;

  const writeTies = (L) => {
    for (let i = 0; i < TIE_MAX; i++) {
      const v = (TIE0 + i * 2) * 3;
      const b = L.boxes[i];
      if (!b) { lPos.fill(0, v, v + 6); continue; }
      lPos[v] = b.lx; lPos[v + 1] = Y_TEXT - 0.13; lPos[v + 2] = 0;
      lPos[v + 3] = b.x; lPos[v + 4] = Y_EXP + 0.36; lPos[v + 5] = 0;
    }
    lPosAt.needsUpdate = true;
  };

  // Invisible hit volume (kept from the old demo)
  const hit = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 16), new THREE.MeshBasicMaterial({ visible: false }));
  hit.userData.projectId = 'reader';
  hit.userData.isProjectHit = true;
  g.add(hit);

  // ── Writers ──
  let gi = 0;
  const glyph = (cell, x, yc, z, sx, sy, rot, cA, cB, mix, alpha) => {
    if (gi >= G_MAX || alpha <= 0.003) return;
    const i = gi++;
    gPos[i * 3] = x; gPos[i * 3 + 1] = yc; gPos[i * 3 + 2] = z;
    gScale[i * 2] = sx; gScale[i * 2 + 1] = sy;
    gRot[i] = rot;
    const uv = cell.uv;
    gUV[i * 4] = uv[0]; gUV[i * 4 + 1] = uv[1]; gUV[i * 4 + 2] = uv[2]; gUV[i * 4 + 3] = uv[3];
    const m = clamp01(mix);
    gCol[i * 4] = PAL[cA * 3] + (PAL[cB * 3] - PAL[cA * 3]) * m;
    gCol[i * 4 + 1] = PAL[cA * 3 + 1] + (PAL[cB * 3 + 1] - PAL[cA * 3 + 1]) * m;
    gCol[i * 4 + 2] = PAL[cA * 3 + 2] + (PAL[cB * 3 + 2] - PAL[cA * 3 + 2]) * m;
    gCol[i * 4 + 3] = clamp01(alpha);
  };
  // text glyph by baseline
  const letterAt = (cell, x, baseline, fs, sc, rot, cA, cB, mix, alpha, z = 0) =>
    glyph(cell, x, baseline + CU * fs, z, QUAD * fs * sc, QUAD * fs * sc, rot, cA, cB, mix, alpha);
  const bar = (x, y, w, h, col, alpha) => glyph(atlas.cells.get('solid'), x, y, 0, w, h, 0, col, col, 0, alpha);

  const tieCol = (i, bright, cA, aA, cB, aB) => {
    const v = (TIE0 + i * 2) * 3;
    for (let e = 0; e < 2; e++) {
      const f = e === 0 ? 0.6 : 1;   // a touch dimmer at the letters' end
      for (let c = 0; c < 3; c++) lCol[v + e * 3 + c] = (PAL[cA * 3 + c] * aA + PAL[cB * 3 + c] * aB) * bright * f;
    }
  };

  g.userData = {
    project: readerProj,
    update: (t) => {
      let s = t % LOOP;
      let si = 0;
      while (si < layouts.length - 1 && s >= layouts[si].T.dur) { s -= layouts[si].T.dur; si++; }
      const L = layouts[si], T = L.T;
      if (si !== lastSi) { writeTies(L); lastSi = si; }
      const fadeOut = 1 - smooth((s - T.fade0) / 0.45);
      gi = 0;

      // ── written sentence ──
      for (let i = 0; i < L.letters.length; i++) {
        const le = L.letters[i];
        const w = L.words[le.word];
        let alpha = 1, cA = CREAM, cB = CREAM, mix = 0, sc = 1, y = Y_TEXT, rot = 0;
        if (s > w.ghostT) alpha = 1 - 0.74 * smooth((s - w.ghostT) / 0.4);
        if (s > le.resolveT) {
          const tau = s - le.resolveT;
          alpha = Math.max(alpha, Math.min(1, 0.26 + tau / 0.1));
          cB = le.finalCol; mix = tau / 0.1;
          sc = 1 + 0.32 * Math.exp(-6 * tau) * Math.sin(16 * tau);
        }
        if (le.focusT && s > le.focusT) {
          const tau = s - le.focusT;
          cA = CORAL; cB = MAGENTA; mix = tau / 0.12;
          sc *= 1 + 0.3 * Math.exp(-6 * tau) * Math.sin(16 * tau);
        }
        if (!L.miss.length && s > T.feed0) {
          // praise: a lime wave runs through the clean sentence
          const d = (s - T.feed0 - 0.05 - le.idx * 0.03) / 0.08;
          const bump = Math.exp(-d * d);
          if (bump > 0.01) { cA = GREEN; cB = LIME; mix = bump; y += 0.11 * bump; sc *= 1 + 0.18 * bump; }
        }
        if (s > T.exit0) {
          const u = clamp01((s - T.exit0 - le.idx * 0.012) / 0.35);
          alpha *= 1 - u; y += u * 0.18; rot = u * 0.3 * (i % 2 ? 1 : -1);
        }
        y += 0.012 * Math.sin(t * 1.4 + i * 0.6);
        letterAt(le.cell, le.x, y, FS_TEXT, sc, rot, cA, cB, mix, alpha);
      }

      // ── stain underlines (and the one magenta lock) ──
      for (let j = 0; j < L.miss.length; j++) {
        const b = L.miss[j];
        if (s < b.stainArr) continue;
        const grow = easeOut(clamp01((s - b.stainArr) / 0.22));
        const focus = L.S.focus === b.k && s > T.focus0;
        const exitA = 1 - clamp01((s - T.exit0) / 0.35);
        bar(b.lx, Y_TEXT - 0.075, b.lw * grow, focus ? 0.045 : 0.03, focus ? MAGENTA : CORAL, exitA);
      }

      // ── expected sounds and heard sounds ──
      for (let k = 0; k < L.boxes.length; k++) {
        const b = L.boxes[k];
        // expected
        if (s > b.expT - 0.08) {
          const tau = s - (b.expT - 0.08);
          let alpha = clamp01(tau / 0.18) * fadeOut, sc = easeOutBack(clamp01(tau / 0.3));
          let y = Y_EXP + 0.01 * Math.sin(t * 1.7 + k), cB = CREAM, mix = 0, show = true;
          if (s >= b.impT) {
            const ti = s - b.impT;
            if (b.match) {
              if (ti > 0.24) show = false;
              cB = GREEN; mix = 1;
              sc = ti < 0.06 ? 1 + (ti / 0.06) * 0.5 : 1.5 * (1 - (ti - 0.06) / 0.18);
            } else {
              cB = CORAL; mix = ti / 0.06;
              y += 0.16 * Math.exp(-7 * ti) * Math.sin(22 * ti);
              sc = 1 + 0.3 * Math.exp(-6 * ti) * Math.sin(18 * ti);
            }
          }
          if (show) letterAt(b.cell, b.x, y, FS_IPA, Math.max(0, sc), 0, CREAM, cB, mix, alpha);
        }
        // heard
        if (s > b.heardT - 0.1) {
          const tau = s - (b.heardT - 0.1);
          const alpha = clamp01(tau / 0.2) * fadeOut;
          const sc = easeOutBack(clamp01(tau / 0.28));
          let x = b.x, y = Y_HEARD, z = 0, rot = 0, sx = sc, sy = sc, cB = LIME, show = true;
          const launch = b.impT - FLIGHT;
          if (s > launch && s < b.impT) {
            const u = (s - launch) / FLIGHT;
            y = Y_HEARD + (Y_EXP - Y_HEARD) * Math.pow(u, 2.2);
            z = 0.35 * Math.sin(Math.PI * u);
            sx = sc * (1 - 0.14 * u); sy = sc * (1 + 0.32 * u);
          } else if (s >= b.impT) {
            const ti = s - b.impT;
            if (b.match) {
              if (ti > 0.12) show = false;
              y = Y_EXP; sx = sy = 1.3 * (1 - ti / 0.12); cB = GREEN;
            } else {
              y = Y_LODGE + (Y_EXP - Y_LODGE) * Math.exp(-6 * ti) * Math.cos(19 * ti);
              x = b.x + 0.17 * (1 - Math.exp(-8 * ti));
              rot = -0.22 + 0.5 * Math.exp(-5 * ti) * Math.sin(17 * ti);
              sx = sy = 0.8;
            }
          }
          if (show) {
            glyph(b.heardCell, x, y + CU * FS_IPA * sy, z, QUAD * FS_IPA * sx, QUAD * FS_IPA * sy, rot, LIME, cB, 1, alpha);
          }
        }
      }

      // ── impact shockwaves ──
      const ringCell = atlas.cells.get('ring');
      for (let k = 0; k < L.boxes.length; k++) {
        const b = L.boxes[k];
        const ti = s - b.impT;
        const cy = Y_EXP + CU * FS_IPA;
        if (ti >= 0 && ti < 0.55) {
          const u = ti / 0.55;
          const d = b.match ? 0.25 + 1.0 * easeOut(u) : 0.2 + 0.55 * easeOut(u);
          glyph(ringCell, b.x, cy, 0.01, d, d, 0, b.match ? GREEN : CORAL, CREAM, 0, Math.pow(1 - u, 1.4) * 0.95);
        }
      }

      // ── rule readout, typed ──
      for (let i = 0; i < L.rule.length; i++) {
        const gl = L.rule[i];
        if (s < gl.t) break;
        letterAt(gl.cell, gl.x, gl.y, gl.fs, 1, 0, DIM, DIM, 0, clamp01((s - gl.t) / 0.06) * fadeOut);
      }

      // ── feedback: snaps in whole, then the tts playhead reads it ──
      const ttsU = clamp01((s - T.tts0) / T.ttsDur);
      const head = L.fx0 + (L.fx1 - L.fx0) * ttsU;
      const speaking = s > T.tts0 && s < T.tts0 + T.ttsDur;
      for (let i = 0; i < L.feed.length; i++) {
        const gl = L.feed[i];
        if (s < gl.t) continue;
        const tau = s - gl.t;
        let bump = 0;
        if (speaking) { const d = (gl.x - head) / 0.12; bump = Math.exp(-d * d); }
        letterAt(gl.cell, gl.x, gl.y + bump * 0.05 - (1 - easeOut(clamp01(tau / 0.18))) * 0.06, gl.fs, 1, 0,
          CREAM, LIME, bump, clamp01(tau / 0.12) * fadeOut);
      }

      // ── labels ──
      for (let i = 0; i < L.labels.length; i++) {
        const [run, a, b] = L.labels[i];
        const alpha = windowed(s, a, b, 0.25) * 0.9;
        if (alpha <= 0.003) continue;
        for (let j = 0; j < run.length; j++) letterAt(run[j].cell, run[j].x, run[j].y, run[j].fs, 1, 0, DIM2, DIM2, 0, alpha);
      }

      // ── gpt streams the next sentence into the top line ──
      const cool = clamp01((s - T.cool0) / 0.5);
      for (let i = 0; i < L.gpt.length; i++) {
        const gp = L.gpt[i];
        if (s < gp.t) continue;
        const tau = s - gp.t;
        const sc = easeOutBack(clamp01(tau / 0.22));
        const y = Y_TEXT + 0.012 * Math.sin(t * 1.4 + gp.le.idx * 0.6);
        letterAt(gp.le.cell, gp.le.x, y, FS_TEXT, sc, 0, VIOLET, CREAM, cool, clamp01(tau / 0.1));
      }
      for (let i = 0; i < L.gptLines.length; i++) {
        const gl = L.gptLines[i];
        if (s < gl.t) continue;
        const grow = easeOut(clamp01((s - gl.t) / 0.25));
        bar(gl.x, Y_TEXT - 0.075, gl.w * grow, 0.03, VIOLET, 1 - cool);
      }

      glyphGeo.instanceCount = gi;
      for (let i = 0; i < gAttrs.length; i++) gAttrs[i].needsUpdate = true;

      // ── particles ──
      const P = L.parts;
      for (let i = 0; i < L.pCount; i++) {
        const o = i * PF;
        const type = P[o], t0 = P[o + 1], dur = P[o + 2];
        const tau = s - t0, u = tau / dur;
        let x = 0, y = 0, z = 0, alpha = 0, size = P[o + 13];
        const seed = P[o + 14];
        if (type === P_ORBIT) {
          const t1 = P[o + 15];
          if (s >= t0 && s < t1 + dur) {
            // orbit around the stuck pair
            const tauO = Math.min(s, t1) - t0;
            const grow = clamp01(tauO / 0.25);
            const ang = seed * 6.283 + tauO * (2.4 + seed * 1.6);
            const rr = grow * (0.22 + 0.05 * Math.sin(tauO * 3 + seed * 9));
            const ox = P[o + 3] + rr * Math.cos(ang) * 1.3;
            const oy = P[o + 4] + rr * Math.sin(ang) * 0.6;
            const oz = rr * Math.sin(ang + 1.3) * 0.5;
            if (s < t1) { x = ox; y = oy; z = oz; alpha = 0.85 * grow; } else {
              const v = clamp01((s - t1) / dur), e = easeInOut(v), ie = 1 - e;
              const cx = (ox + P[o + 6]) / 2 + (seed - 0.5) * 0.5, cy = Math.max(oy, P[o + 7]) + 0.3;
              x = ie * ie * ox + 2 * ie * e * cx + e * e * P[o + 6];
              y = ie * ie * oy + 2 * ie * e * cy + e * e * P[o + 7];
              z = ie * ie * oz + 2 * ie * e * 0.3 + e * e * P[o + 8];
              alpha = v > 0.85 ? (1 - v) / 0.15 : 1;
              size *= 1.15;
            }
          }
        } else if (type === P_TTS) {
          if (s >= t0 && s < P[o + 15]) {
            const ph = P[o + 10] + (P[o + 11] - P[o + 10]) * clamp01(u);
            x = P[o + 3];
            if (x <= ph + 0.01) {
              const fresh = Math.exp(-(ph - x) * 2.2);
              y = P[o + 4] + P[o + 9] * Math.sin(s * 26 + seed * 40) * (0.45 + 0.55 * fresh);
              z = 0;
              alpha = 0.9 * (1 - smooth((s - (P[o + 15] - 0.45)) / 0.45));
            }
          }
        } else if (u >= 0 && u <= 1) {
          if (type === P_DIS) {
            const e = easeInOut(u), ie = 1 - e;
            x = ie * ie * P[o + 3] + 2 * ie * e * P[o + 9] + e * e * P[o + 6];
            y = ie * ie * P[o + 4] + 2 * ie * e * P[o + 10] + e * e * P[o + 7];
            z = 2 * ie * e * P[o + 11];
            alpha = 0.9 * Math.min(1, u / 0.12) * (u > 0.82 ? (1 - u) / 0.18 : 1);
          } else if (type === P_VOICE) {
            const split = 0.55;
            const R = 0.085;
            if (u < split) {
              const v = u / split;
              const ang = seed * 6.283 + v * 18;
              x = P[o + 3] + (RING_EXIT - P[o + 3]) * v;
              y = P[o + 4] + R * Math.cos(ang);
              z = R * Math.sin(ang);
              alpha = 0.9 * Math.min(1, v / 0.15);
            } else {
              const ang = seed * 6.283 + 18;
              const sx0 = RING_EXIT, sy0 = P[o + 4] + R * Math.cos(ang), sz0 = R * Math.sin(ang);
              const e = easeOut((u - split) / (1 - split)), ie = 1 - e;
              x = ie * ie * sx0 + 2 * ie * e * P[o + 9] + e * e * P[o + 6];
              y = ie * ie * sy0 + 2 * ie * e * P[o + 10] + e * e * P[o + 7];
              z = ie * ie * sz0 + 2 * ie * e * P[o + 11];
              alpha = 0.9 * (u > 0.9 ? (1 - u) / 0.1 : 1);
            }
          } else if (type === P_SPARK) {
            const f = (1 - Math.exp(-5 * tau)) / 5;
            x = P[o + 3] + P[o + 9] * f;
            y = P[o + 4] + P[o + 10] * f - 0.35 * tau * tau;
            z = P[o + 5] + P[o + 11] * f;
            alpha = Math.pow(1 - u, 1.6);
            size *= 1 - 0.5 * u;
          } else if (type === P_EXIT) {
            x = P[o + 3] + P[o + 9] * tau;
            y = P[o + 4] + P[o + 10] * tau + 0.25 * tau * tau;
            z = P[o + 5] + P[o + 11] * tau;
            alpha = 0.85 * Math.pow(1 - u, 1.3);
          } else if (type === P_GPT) {
            const e = easeOut(u);
            x = P[o + 3] + (P[o + 6] - P[o + 3]) * e + Math.sin(u * Math.PI) * 0.12 * (seed - 0.5);
            y = P[o + 4] + (P[o + 7] - P[o + 4]) * e;
            z = P[o + 5] * (1 - e);
            alpha = 0.95 * Math.min(1, u / 0.2);
          }
        }
        pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
        const c = P[o + 12] * 3;
        pCol[i * 4] = PAL[c]; pCol[i * 4 + 1] = PAL[c + 1]; pCol[i * 4 + 2] = PAL[c + 2];
        pCol[i * 4 + 3] = alpha;
        pSize[i] = alpha > 0.003 ? size : 0;
      }
      pGeo.setDrawRange(0, L.pCount);
      pPosAt.needsUpdate = true; pColAt.needsUpdate = true; pSizeAt.needsUpdate = true;

      // ── rings light as the voice passes; ties flash on g2p and on stain ──
      for (let ri = 0; ri < RING_X.length; ri++) {
        const act = windowed(s, VOICE0 + ri * 0.07, T.lastVoice - 0.6 + ri * 0.07, 0.25) * (0.8 + 0.2 * Math.sin(s * 31 + ri * 2));
        const v0 = ri * RING_VERTS * 3;
        for (let c = 0; c < 3; c++) {
          const col = PAL[DIM2 * 3 + c] * 0.55 * (1 - act) + PAL[LIME * 3 + c] * act;
          for (let v = v0 + c; v < v0 + RING_VERTS * 3; v += 3) lCol[v] = col;
        }
      }
      for (let i = 0; i < TIE_MAX; i++) {
        const b = L.boxes[i];
        if (!b) { tieCol(i, 0, CREAM, 0, CREAM, 0); continue; }
        const aG = windowed(s, b.disT, b.expT + 0.3, 0.15) * 0.4;
        const aS = b.match ? 0 : windowed(s, b.stainT, T.exit0 + 0.2, 0.12) * (0.35 + 0.4 * Math.exp(-3 * Math.max(0, s - b.stainT)));
        tieCol(i, 1, CREAM, aG, CORAL, aS);
      }
      lColAt.needsUpdate = true;

      // ── a small physical jolt on every miss ──
      let jx = 0, jy = 0;
      for (let j = 0; j < L.miss.length; j++) {
        const ti = s - L.miss[j].impT;
        if (ti >= 0 && ti < 0.6) { const d = 0.028 * Math.exp(-9 * ti); jx += d * Math.sin(50 * ti); jy += d * Math.cos(43 * ti); }
      }
      inner.position.set(jx, jy, 0);
    },
  };
  return g;
}
