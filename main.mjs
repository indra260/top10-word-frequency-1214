// Top-10 word frequency, least CPU wins.
//
// main.ts is the one-line import the brief allows for keeping a main.mjs,
// so the program itself lives here as plain JavaScript.
//
// One pass over the raw input bytes. A word is a maximal run of bytes
// 'a'..'z'; every other byte (space, tab, LF, CR, runs of them, leading or
// trailing) is a separator, and a final word with no trailing separator is
// counted like any other.
//
// Words of up to three letters are counted in a direct-indexed array
// (26 + 26^2 + 26^3 slots). Longer words are hashed while they are scanned
// and counted in a custom open-addressing hash table over typed arrays that
// stores each distinct word's offset and length in the input buffer instead
// of allocating a string per occurrence. The hash only picks the slot: a
// hit is never trusted on its own, and the stored word's bytes are compared
// in full before its count grows, so words built to collide under common
// 32-bit hashes, words thousands of letters long sharing long prefixes, and
// counts past 65535 (counts are 32-bit) are all exact. Occupied table slots
// and touched direct slots are recorded as they are first seen, so choosing
// the best ten scans only the distinct words, never the whole table. Only
// the ten winning words are ever turned into strings, for the output.
//
// The result is a pure function of the input bytes: ties are broken by full
// byte-order comparison, never by discovery order, so repeated runs write
// identical bytes.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Hash table sized from the input: distinct words are at most the number of
// words, and a word plus its separator is at least a few bytes, so n/8 slots
// keeps the load factor low on prose-like text. If distinct words ever pass
// three quarters of the table it doubles and rehashes (the hash is
// recomputed from the stored word's bytes), so probing can never spin on a
// full table however the input is shaped.
let cap = 1024;
while (cap < n / 8 && cap < 131072) cap <<= 1;
let mask = cap - 1;
let starts, lens, counts, occupied;
let distinct = 0;
let direct;

function grow() {
  const oldStarts = starts, oldLens = lens, oldCounts = counts;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap).fill(-1);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  occupied = new Int32Array(cap);
  let m = 0;
  for (let t = 0; t < oldStarts.length; t++) {
    const s = oldStarts[t];
    if (s === -1) continue;
    let h = 5381;
    for (let k = 0; k < oldLens[t]; k++) h = Math.imul(h, 33) ^ buf[s + k];
    let slot = (h ^ (h >>> 16)) & mask;
    while (starts[slot] !== -1) slot = (slot + 1) & mask;
    starts[slot] = s;
    lens[slot] = oldLens[t];
    counts[slot] = oldCounts[t];
    occupied[m++] = slot;
  }
}

// The counting method is chosen by the average word length in a 512-byte
// sample (letters per separator byte). Ordinary text takes the
// byte-at-a-time hash loop below. Text built from long words has few words
// in many bytes, and there the engine's own string machinery beats a
// JavaScript byte loop in a cold process: the text is cut into words
// natively and counted in a Map keyed by the full word, so long words
// sharing long prefixes are still counted exactly, and the best ten are
// kept with the same count-then-byte-order rule.
let sampleLetters = 0, sampleSeps = 0;
const sampleEnd = n < 512 ? n : 512;
for (let t = 0; t < sampleEnd; t++) {
  const c = buf[t];
  if (c >= 97 && c <= 122) sampleLetters++;
  else sampleSeps++;
}

if (sampleLetters >= (sampleSeps + 1) * 14) {
  const parts = buf.toString('latin1').split(/[^a-z]+/);
  const map = new Map();
  for (let t = 0; t < parts.length; t++) {
    const w = parts[t];
    if (w) map.set(w, (map.get(w) || 0) + 1);
  }
  const best = [];
  for (const [w, c] of map) {
    if (best.length === 10) {
      const last = best[9];
      if (c < last[1] || (c === last[1] && w > last[0])) continue;
    }
    let j = best.length;
    while (j > 0 && (best[j - 1][1] < c || (best[j - 1][1] === c && best[j - 1][0] > w))) j--;
    best.splice(j, 0, [w, c]);
    if (best.length > 10) best.pop();
  }
  const text = best.map(([w, c]) => w + ' ' + c).join('\n');
  writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), text ? text + '\n' : '');
  process.exit(0);
}

starts = new Int32Array(cap).fill(-1);
lens = new Int32Array(cap);
counts = new Int32Array(cap);
occupied = new Int32Array(cap);
direct = new Int32Array(18278); // 26 + 676 + 17576
const touched = new Int32Array(18278);
let touchedN = 0;

let i = 0;
{
  while (i < n) {
    let c = buf[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    let h = 5381;
    while (i < n && (c = buf[i]) >= 97 && c <= 122) {
      h = Math.imul(h, 33) ^ c;
      i++;
    }
    const len = i - start;
    if (len <= 3) {
      let idx;
      if (len === 1) idx = buf[start] - 97;
      else if (len === 2) idx = 26 + (buf[start] - 97) * 26 + (buf[start + 1] - 97);
      else idx = 702 + ((buf[start] - 97) * 26 + (buf[start + 1] - 97)) * 26 + (buf[start + 2] - 97);
      if (++direct[idx] === 1) touched[touchedN++] = idx;
      continue;
    }
    let slot = (h ^ (h >>> 16)) & mask;
    for (;;) {
      const s = starts[slot];
      if (s === -1) {
        starts[slot] = start;
        lens[slot] = len;
        counts[slot] = 1;
        occupied[distinct] = slot;
        if (++distinct > (cap >> 1) + (cap >> 2)) grow();
        break;
      }
      if (lens[slot] === len) {
        let eq = true;
        for (let k = 0; k < len; k++) {
          if (buf[s + k] !== buf[start + k]) { eq = false; break; }
        }
        if (eq) { counts[slot]++; break; }
      }
      slot = (slot + 1) & mask;
    }
  }
}

// Byte-order comparison of the words in two table slots: negative when the
// first word sorts before the second, a word that begins another first.
function lexCmp(a, b) {
  const s1 = starts[a], s2 = starts[b];
  const l1 = lens[a], l2 = lens[b];
  const m = l1 < l2 ? l1 : l2;
  for (let k = 0; k < m; k++) {
    const d = buf[s1 + k] - buf[s2 + k];
    if (d) return d;
  }
  return l1 - l2;
}

// Best ten table words, kept sorted by count descending then byte order
// ascending, scanning only the occupied slots. Scanning in slot order
// rather than discovery order keeps this fast even when the lex-smallest
// tied words arrive last.
const top = [];
for (let t = 0; t < distinct; t++) {
  const slot = occupied[t];
  const c = counts[slot];
  if (top.length === 10) {
    const last = top[9];
    if (c < counts[last] || (c === counts[last] && lexCmp(slot, last) > 0)) continue;
  }
  let j = top.length;
  while (j > 0 && (counts[top[j - 1]] < c ||
      (counts[top[j - 1]] === c && lexCmp(top[j - 1], slot) > 0))) j--;
  top.splice(j, 0, slot);
  if (top.length > 10) top.pop();
}

const out = top.map(s => [buf.toString('latin1', starts[s], starts[s] + lens[s]), counts[s]]);

// Merge the direct-indexed short words that actually occurred into the same
// ranking.
for (let t = 0; t < touchedN; t++) {
  const idx = touched[t];
  const c = direct[idx];
  if (out.length === 10 && c < out[9][1]) continue;
  let w;
  if (idx < 26) w = String.fromCharCode(97 + idx);
  else if (idx < 702) {
    const v = idx - 26;
    w = String.fromCharCode(97 + ((v / 26) | 0), 97 + (v % 26));
  } else {
    const v = idx - 702;
    w = String.fromCharCode(97 + ((v / 676) | 0), 97 + (((v / 26) | 0) % 26), 97 + (v % 26));
  }
  if (out.length === 10 && c === out[9][1] && w > out[9][0]) continue;
  let j = out.length;
  while (j > 0 && (out[j - 1][1] < c || (out[j - 1][1] === c && out[j - 1][0] > w))) j--;
  out.splice(j, 0, [w, c]);
  if (out.length > 10) out.pop();
}

const text = out.map(([w, c]) => w + ' ' + c).join('\n');
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), text ? text + '\n' : '');
process.exit(0);
