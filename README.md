# Top-10 Word Frequency Sprint — packed-code counter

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

Approach: one pass over the raw input bytes, where a word is a maximal run of
`a`–`z` and every other byte separates, so spaces, tabs, LFs, CRs, runs of
whitespace, leading/trailing whitespace, and a final word with no trailing
whitespace are all handled by the same scan. Word identity is packed, never
hashed-and-trusted: a letter is a base-27 digit (`a`=1..`z`=26, 0 padding), so
a word of up to twelve letters fits exactly in two 32-bit codes, left-aligned
so numeric order of the code pair is byte order of the word (padding sorts
before any letter, so a word that begins another comes first). Words of up to
three letters are counted by direct index on their code; words of four to
twelve letters go in an open-addressing table over typed arrays, allocated
only when the first such word appears, where a hit requires both codes to
match — that is the whole word, so words engineered to collide under common
32-bit hashes and counts past 65,535 (counts are 32-bit) are exact, and no
stored word's bytes are rescanned. Longer words in ordinary text are counted
by their full string in a null-prototype object, so `constructor` is an
ordinary word. Text built from long words (few words in many bytes, up to
3,000 letters sharing long prefixes), recognised from the average word length
in a 512-byte sample, instead lets the engine's native string machinery cut
and count the full words, which measured faster in a cold process for that
shape, with the same exact top-ten rule. Occupied table slots and touched
direct slots are recorded as first seen, so selecting the best ten scans only
distinct words, and only those ten words are materialised as strings.

Determinism: the scan, the packing, the table probing, and the top-ten
selection are pure functions of the input bytes — no randomness, no clock, no
iteration-order dependence in the result (ties are broken by byte order, not
discovery order) — so repeated runs write identical bytes.

The design was chosen by benchmarking cold-process CPU (the scored quantity,
net of a do-nothing control) against the previous version of this entry on
synthetic texts shaped like the hidden tests (prose with ~20–30k distinct
words, ~88k mostly-singleton distinct words, seven short distinct words,
all-tied distinct words, one-line text, mixed whitespace, and multi-megabyte
long-word families) plus the kit's practice example, and validated against an
independent naive implementation on randomised cases plus the kit's public
examples.
