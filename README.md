# Top-10 Word Frequency Sprint — byte-scan hash counter

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/indra260/top10-word-frequency-1214/rank.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/indra260/top10-word-frequency-1214/reward.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

## About

Entry for the make.fun bounty "Fastest Top-10 Word Frequency Sprint in Node"
(`u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636`), where the
qualifying entry with the least CPU time wins. The program is `main.ts` at the
repository root, run by Node.js 22 (`node main.ts`), using only the Node.js
standard library and no network. As the brief allows, `main.ts` is the one
line `import './main.mjs';` and the program itself is plain JavaScript in
`main.mjs`, which keeps the per-run startup work small. Per test it reads the
single input file from the input directory (`MAKEFUN_INPUT_DIR`, default
`/input`) and writes the answer to the same-named `.out` file in the output
directory (`MAKEFUN_OUTPUT_DIR`, default `/output`): the ten most frequent
lowercase `a-z` words, one per line as `word count`, highest count first,
ties in ascending byte order, and every distinct word when there are fewer
than ten.

Approach: the counting method is chosen from the average word length in a
512-byte sample of the input. Ordinary text takes one pass over the raw input
bytes: words are maximal runs of bytes `a`–`z` and every other byte is a
separator, so spaces, tabs, LFs, CRs, runs of whitespace, leading/trailing
whitespace, and a final word with no trailing whitespace are all handled by
the same scan. Words of up to three letters are counted in a direct-indexed
array; longer words are hashed as they are scanned and counted in a custom
open-addressing hash table over typed arrays that stores the word's offset
and length in the input buffer instead of allocating a string per occurrence.
The hash only picks the slot and is never trusted on its own: the stored
word's bytes are compared in full before a count is incremented, so words
engineered to collide under common 32-bit hashes and counts past 65,535
(counts are 32-bit) are counted exactly. Occupied table slots and touched
direct slots are recorded as they are first seen, so selecting the best ten
scans only the distinct words rather than the whole table, with exact
count-then-byte-order comparisons, and only those ten words are materialised
as strings for output. Text built from long words (few words in many bytes,
up to 3,000 letters sharing long prefixes) instead lets the engine's native
string machinery cut and count the full words in a `Map`, which measured
faster in a cold process for that shape, with the same exact top-ten rule.

Determinism: the scan, the hash, the table probing, and the top-ten selection
are all pure functions of the input bytes — no randomness, no clock, no
iteration-order dependence in the result (ties are broken by full byte-order
comparison, not by discovery order) — so repeated runs write identical bytes.

The design was chosen by benchmarking cold-process CPU (the scored quantity,
net of a do-nothing control) against the previous version of this entry and
against latin1-split-plus-`Map` baselines on synthetic texts shaped like the
hidden tests (prose with ~20k distinct words, ~88k mostly-singleton distinct
words, seven short distinct words, all-tied distinct words, one-line text,
and multi-megabyte long-word families) and validated against an independent
naive implementation on randomised cases plus the kit's public examples.
