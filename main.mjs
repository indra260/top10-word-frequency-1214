// Top-10 word frequency, least CPU wins. main.ts is the one-line import
// the brief allows for keeping a main.mjs, so the program lives here.
//
// One pass over the raw bytes: a word is a maximal run of 'a'..'z', every
// other byte separates, and a final word with no trailing separator counts
// like any other. Identity is packed, never hashed-and-trusted: a letter
// is a base-27 digit (a=1..z=26, 0 padding), so up to twelve letters fit
// exactly in two 32-bit left-aligned codes, and numeric order of the code
// pair is byte order of the word (padding sorts before any letter, so a
// word that begins another comes first). Up to three letters: direct
// index on the code. Four to twelve: an open-addressing table over typed
// arrays, allocated only when the first such word is seen, where a hit
// needs both codes -- that is the whole word, so hash-collision words are
// exact and no stored bytes are rescanned; the table doubles past three
// quarters full, rehashing from the codes. Longer words in ordinary text
// count by full string in a null-prototype object ("constructor" is an
// ordinary word); long-word text, recognised from a 512-byte sample, is
// cut and counted natively instead. Counts are 32-bit. Occupied and
// touched slots are recorded as first seen, so choosing the best ten
// scans only distinct words and only the winners become strings. Ties
// break by byte order, never discovery order: output is deterministic.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;
const outPath = outDir + '/' + name.replace(/\.in$/, '.out');

let letters = 0, seps = 0;
const sampleEnd = n < 512 ? n : 512;
for (let t = 0; t < sampleEnd; t++) {
  const c = buf[t];
  if (c >= 97 && c <= 122) letters++; else seps++;
}

if (letters >= (seps + 1) * 14) {
  const parts = buf.toString('latin1').split(/[ \t\r\n]+/);
  const counts = Object.create(null);
  for (let t = 0; t < parts.length; t++) {
    const w = parts[t];
    if (w) counts[w] = (counts[w] || 0) + 1;
  }
  const best = [];
  for (const w in counts) {
    const c = counts[w];
    if (best.length === 10 && (c < best[9][1] || (c === best[9][1] && w > best[9][0]))) continue;
    let j = best.length;
    while (j > 0 && (best[j - 1][1] < c || (best[j - 1][1] === c && best[j - 1][0] > w))) j--;
    best.splice(j, 0, [w, c]);
    if (best.length > 10) best.pop();
  }
  const text = best.map(([w, c]) => w + ' ' + c).join('\n');
  writeFileSync(outPath, text ? text + '\n' : '');
  process.exit(0);
}

let cap = 1024;
while (cap < n / 8 && cap < 131072) cap <<= 1;
let mask = cap - 1;
let keysA = null, keysB = null, counts = null, occupied = null, distinct = 0;

function grow() {
  const oA = keysA, oB = keysB, oC = counts, oO = occupied;
  cap <<= 1; mask = cap - 1;
  keysA = new Int32Array(cap); keysB = new Int32Array(cap);
  counts = new Int32Array(cap); occupied = new Int32Array(cap);
  for (let t = 0; t < distinct; t++) {
    const os = oO[t], a = oA[os], b = oB[os];
    let h = Math.imul(a ^ b, 2654435761);
    let slot = (h ^ (h >>> 13)) & mask;
    while (keysA[slot] !== 0) slot = (slot + 1) & mask;
    keysA[slot] = a; keysB[slot] = b; counts[slot] = oC[os];
    occupied[t] = slot;
  }
}

const direct = new Int32Array(19683); // every code of up to 3 letters
const touched = new Int32Array(18278);
let touchedN = 0, longCounts = null;
// Left-alignment factors 27^0..27^6: a code holding k of six digits is
// scaled by 27^(6-k) so its first letter is most significant.
const SCALE = [1, 27, 729, 19683, 531441, 14348907, 387420489];

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let codeA = 0, codeB = 0, len = 0;
  while (i < n && (c = buf[i]) >= 97 && c <= 122) {
    if (len < 6) codeA = codeA * 27 + c - 96;
    else if (len < 12) codeB = codeB * 27 + c - 96;
    len++; i++;
  }
  if (len <= 3) {
    if (++direct[codeA] === 1) touched[touchedN++] = codeA;
    continue;
  }
  if (len > 12) {
    if (!longCounts) longCounts = Object.create(null);
    const w = buf.toString('latin1', start, i);
    longCounts[w] = (longCounts[w] || 0) + 1;
    continue;
  }
  if (!keysA) {
    keysA = new Int32Array(cap); keysB = new Int32Array(cap);
    counts = new Int32Array(cap); occupied = new Int32Array(cap);
  }
  codeA *= SCALE[len < 6 ? 6 - len : 0];
  if (len > 6) codeB *= SCALE[12 - len];
  let h = Math.imul(codeA ^ codeB, 2654435761);
  let slot = (h ^ (h >>> 13)) & mask;
  for (;;) {
    const a = keysA[slot];
    if (a === 0) {
      keysA[slot] = codeA; keysB[slot] = codeB; counts[slot] = 1;
      occupied[distinct] = slot;
      if (++distinct > (cap >> 1) + (cap >> 2)) grow();
      break;
    }
    if (a === codeA && keysB[slot] === codeB) { counts[slot]++; break; }
    slot = (slot + 1) & mask;
  }
}

// Best ten table words, kept sorted by count descending then code pair
// ascending (byte order), scanning only the occupied slots.
const top = new Int32Array(10);
let topN = 0;
for (let t = 0; t < distinct; t++) {
  const slot = occupied[t], c = counts[slot];
  if (topN === 10) {
    const last = top[9], lc = counts[last];
    if (c < lc) continue;
    if (c === lc && (keysA[slot] > keysA[last] ||
        (keysA[slot] === keysA[last] && keysB[slot] > keysB[last]))) continue;
  }
  let j = topN < 10 ? topN : 9;
  while (j > 0) {
    const p = top[j - 1], pc = counts[p];
    if (pc > c) break;
    if (pc === c && (keysA[p] < keysA[slot] ||
        (keysA[p] === keysA[slot] && keysB[p] < keysB[slot]))) break;
    if (j < 10) top[j] = p;
    j--;
  }
  top[j] = slot;
  if (topN < 10) topN++;
}

const out = [];
for (let t = 0; t < topN; t++) {
  const s = top[t], a = keysA[s], b = keysB[s];
  let w = '';
  for (let p = 5; p >= 0; p--) { const d = ((a / SCALE[p]) | 0) % 27; if (d) w += String.fromCharCode(96 + d); }
  for (let p = 5; p >= 0; p--) { const d = ((b / SCALE[p]) | 0) % 27; if (d) w += String.fromCharCode(96 + d); }
  out.push([w, counts[s]]);
}

// Merge the short direct-indexed words and any over-twelve-letter words
// into the same ranking.
function merge(w, c) {
  if (out.length === 10 && (c < out[9][1] || (c === out[9][1] && w > out[9][0]))) return;
  let j = out.length;
  while (j > 0 && (out[j - 1][1] < c || (out[j - 1][1] === c && out[j - 1][0] > w))) j--;
  out.splice(j, 0, [w, c]);
  if (out.length > 10) out.pop();
}

for (let t = 0; t < touchedN; t++) {
  const code = touched[t], c = direct[code];
  if (out.length === 10 && c < out[9][1]) continue;
  let w;
  if (code <= 26) w = String.fromCharCode(96 + code);
  else if (code <= 728) w = String.fromCharCode(96 + ((code / 27) | 0), 96 + (code % 27));
  else w = String.fromCharCode(96 + ((code / 729) | 0), 96 + (((code / 27) | 0) % 27), 96 + (code % 27));
  merge(w, c);
}
if (longCounts) for (const w in longCounts) merge(w, longCounts[w]);

const text = out.map(([w, c]) => w + ' ' + c).join('\n');
writeFileSync(outPath, text ? text + '\n' : '');
process.exit(0);
