// kernel.test.mjs — fallroom's kernel (the KERNEL block of index.html, generated into kernel.mjs).
// Expected values are worked out from the rules, or from an independent formula written here; witness v0.6 checks
// that every test bites (receipts/witness.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isBytes, WORDS, words3, u64, concat, sealSeed, boundText, BES_EDGES, besHist, shannon, besSummary, besSimilarity, GEP,
  besValid, gepDecide,
} from './kernel.mjs';

// Jensen-Shannon similarity, written independently in bits, to check besSimilarity against
const jsSim = (aH, bH) => {
  const a = aH.map((x) => x / 1000), b = bH.map((x) => x / 1000), m = a.map((x, i) => (x + b[i]) / 2);
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > 0) d += 0.5 * a[i] * Math.log2(a[i] / m[i]);
    if (b[i] > 0) d += 0.5 * b[i] * Math.log2(b[i] / m[i]);
  }
  return 1 - d;
};

test('the room words: 63 different words, three picked by the first three bytes', () => {
  assert.equal(WORDS.length, 63);
  assert.equal(new Set(WORDS).size, 63);
  assert.equal(WORDS[0], 'falcon');
  assert.equal(WORDS[62], 'hollow');
  assert.deepEqual(words3([0, 1, 62, 9, 9]), ['falcon', 'ember', 'hollow']);   // bytes after the third are ignored
  assert.deepEqual(words3([63, 64, 255]), ['falcon', 'ember', 'onyx']);        // 255 = 4 x 63 + 3
});

test('u64: the first 8 bytes, big-endian, as an unsigned 64-bit number', () => {
  assert.equal(u64([1, 2, 3, 4, 5, 6, 7, 8]), 0x0102030405060708n);
  assert.equal(u64([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 0x0102030405060708n);   // the rest is ignored
  assert.equal(u64(new Uint8Array(8).fill(255)), (1n << 64n) - 1n);
  assert.equal(u64(new Uint8Array(8)), 0n);
  assert.equal(u64([0, 0, 0, 0, 0, 0, 1, 0]), 256n);
});

test('concat: bytes in order, any number of pieces', () => {
  assert.deepEqual([...concat(new Uint8Array([1, 2]), new Uint8Array([3]), new Uint8Array([]), new Uint8Array([4, 5]))], [1, 2, 3, 4, 5]);
  assert.equal(concat().length, 0);
  assert.ok(concat(new Uint8Array([7])) instanceof Uint8Array);
});

test('sealSeed: the room half XOR the sender half, kept to 64 bits', () => {
  const three = [0, 0, 0, 0, 0, 0, 0, 3];
  assert.equal(sealSeed(5n, three), 6n);                                 // 5 ^ 3
  assert.equal(sealSeed((1n << 64n) + 5n, three), 6n);                   // wrapped to 64 bits
  assert.equal(sealSeed(0n, new Uint8Array(8).fill(255)), (1n << 64n) - 1n);
  assert.notEqual(sealSeed(5n, three), sealSeed(5n, [0, 0, 0, 0, 0, 0, 0, 4]));   // another key, another seed
});

test('boundText: every field a relay could change is in the signed text, the behaviour summary included', () => {
  const m = { id: 'a1', ts: 17, fp: 'f0', iv: 'IV', ct: 'CT', bes: { h: 1, n: 9 } };
  assert.equal(boundText(m), 'a1|17|f0|IV|CT|{"h":1,"n":9}');
  assert.equal(boundText({ ...m, bes: null }), 'a1|17|f0|IV|CT|null');
  assert.equal(boundText({ id: 'a1', ts: 17, fp: 'f0', iv: 'IV', ct: 'CT' }), 'a1|17|f0|IV|CT|null');
  for (const k of ['id', 'ts', 'fp', 'iv', 'ct', 'bes']) assert.notEqual(boundText({ ...m, [k]: k === 'bes' ? { h: 2, n: 9 } : 'x' }), boundText(m), k);
});

test('besHist: six buckets split at 50, 100, 200, 400 and 800 ms, as shares of all gaps', () => {
  assert.deepEqual(BES_EDGES, [50, 100, 200, 400, 800]);
  // each edge starts the next bucket: 49.9 | 50 99 | 100 199 | 200 399 | 400 799 | 800 5000
  const t = [49.9, 50, 99, 100, 199, 200, 399, 400, 799, 800, 5000];
  assert.deepEqual(besHist(t), [1, 2, 2, 2, 2, 2].map((x) => x / 11));
  assert.deepEqual(besHist([]), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(besHist([NaN, 30]), [1, 0, 0, 0, 0, 0]);   // a gap that is not a number lands in the first bucket
  assert.deepEqual(besHist([120, 150]), [0, 0, 1, 0, 0, 0]);
});

test('shannon: entropy in nats; empty buckets add nothing', () => {
  assert.equal(shannon([0.5, 0.5, 0, 0]), Math.log(2));
  assert.equal(shannon([1, 0, 0]), 0);
  assert.equal(shannon([0.25, 0.25, 0.25, 0.25]), Math.log(4));
  assert.equal(shannon([]), 0);
});

test('besSummary: what one message says about its own typing', () => {
  const keys = { t: [100, 300, 50], corr: 2, chars: 4 };
  assert.deepEqual(besSummary(keys, 4), { h: Math.round(Math.log(3) * 1000), hist: [0, 333, 333, 333, 0, 0], n: 4, corr: 2, paste: 0, mps: 100 });
  assert.deepEqual(keys.t, [100, 300, 50]);                                         // the record is not changed
  assert.equal(besSummary({ t: [10, 20, 30, 40], corr: 0, chars: 5 }, 5).mps, 30);   // the upper middle of an even count
  assert.equal(besSummary({ t: [10.6], corr: 0, chars: 2 }, 2).mps, 11);
  assert.equal(besSummary({ t: [], corr: 0, chars: 0 }, 0).mps, 0);
  // pasted: 12 characters or more, with at most 35% of them typed (rounded up: 12 x 0.35 = 4.2, so 5)
  assert.equal(besSummary({ t: [], corr: 0, chars: 5 }, 12).paste, 1);
  assert.equal(besSummary({ t: [], corr: 0, chars: 6 }, 12).paste, 0);
  assert.equal(besSummary({ t: [], corr: 0, chars: 1 }, 11).paste, 0);              // too short to call pasted
});

test('besSimilarity: 1 for the same rhythm, 0 for none in common, the Jensen-Shannon value between', () => {
  const human = [80, 180, 320, 240, 120, 60];
  assert.equal(besSimilarity(human, human), 1);
  assert.equal(besSimilarity([1000, 0, 0, 0, 0, 0], [0, 1000, 0, 0, 0, 0]), 0);
  const a = [1000, 0, 0, 0, 0, 0], b = [500, 500, 0, 0, 0, 0];
  assert.ok(Math.abs(besSimilarity(a, b) - jsSim(a, b)) < 1e-12);
  assert.ok(Math.abs(besSimilarity(b, a) - besSimilarity(a, b)) < 1e-15);           // symmetric
  assert.ok(Math.abs(besSimilarity(human, [0, 0, 301, 699, 0, 0]) - jsSim(human, [0, 0, 301, 699, 0, 0])) < 1e-12);
});

test('besValid: six finite numbers and finite counts, nothing else', () => {
  const ok = { hist: [1, 2, 3, 4, 5, 6], h: 1, n: 8 };
  assert.equal(besValid(ok), true);
  for (const bad of [null, undefined, 5, 'x', {}, { ...ok, hist: [1, 2, 3, 4, 5] }, { ...ok, hist: [1, 2, 3, 4, 5, 6, 7] },
    { ...ok, hist: [1, 2, NaN, 4, 5, 6] }, { ...ok, hist: [1, 2, '3', 4, 5, 6] }, { ...ok, hist: 'abcdef' },
    { ...ok, h: Infinity }, { ...ok, h: undefined }, { ...ok, n: '8' }]) assert.equal(besValid(bad), false, JSON.stringify(bad));
});

const HUMAN = [80, 180, 320, 240, 120, 60];
const sig = (hist, h, n = 20, paste = 0) => ({ hist, h, n, corr: 1, paste, mps: 180 });
const judged = (lastH = 1000) => new Map([['p', { hist: HUMAN.slice(), h: 1000, count: 4, lastH }]]);

test('gepDecide: the constants', () => assert.deepEqual(GEP, { k: 6, eps: 150, warm: 4 }));

test('gepDecide: a malformed summary is an anomaly and teaches nothing', () => {
  for (const bad of [{}, null, { hist: [1], h: 1, n: 20 }, { hist: HUMAN, h: NaN, n: 20 }]) {
    const B = judged();
    assert.deepEqual(gepDecide(B, 'p', bad), { verdict: 'anomaly', reason: 'malformed behaviour summary', A: 0, E: 100, dS: 0 });
    assert.deepEqual(B.get('p'), { hist: HUMAN, h: 1000, count: 4, lastH: 1000 });
  }
});

test('gepDecide: pasted is an anomaly, short is too short to score, and neither starts a baseline', () => {
  const B = new Map();
  assert.deepEqual(gepDecide(B, 'p', sig(HUMAN, 1000, 3, 1)), { verdict: 'anomaly', reason: 'pasted, not typed', A: 0, E: 100, dS: 0 });
  assert.deepEqual(gepDecide(B, 'p', sig(HUMAN, 1000, 7)), { verdict: 'weak', reason: 'too short to score', A: 100, E: 0, dS: 0 });
  assert.equal(B.size, 0);
  assert.equal(gepDecide(B, 'p', sig(HUMAN, 1000, 8)).verdict, 'warming');          // 8 keys is enough
});

test('gepDecide: the first four messages build the baseline, whatever they look like', () => {
  const B = new Map();
  assert.deepEqual(gepDecide(B, 'p', sig(HUMAN, 1000)), { verdict: 'warming', reason: 'building baseline', A: 100, E: 0, dS: 0 });
  assert.deepEqual(B.get('p'), { hist: HUMAN, h: 1000, count: 1, lastH: 1000 });
  assert.equal(gepDecide(B, 'p', sig([0, 0, 1000, 0, 0, 0], 0)).verdict, 'warming');  // even a very different one
  assert.equal(B.get('p').count, 2);
  gepDecide(B, 'p', sig(HUMAN, 1000));
  assert.equal(B.get('p').count, 3);
  assert.equal(gepDecide(B, 'p', sig(HUMAN, 1000)).verdict, 'warming');              // count 3 is still warming
  assert.equal(B.get('p').count, 4);
  assert.notEqual(gepDecide(B, 'p', sig(HUMAN, 1000)).verdict, 'warming');           // count 4 is judged
  const two = new Map();
  gepDecide(two, 'p', sig(HUMAN, 1000));
  assert.equal(gepDecide(two, 'q', sig(HUMAN, 1000)).verdict, 'warming');            // one baseline per person
  assert.equal(two.size, 2);
});

test('gepDecide: self needs E under 30 and A over 70, in the whole per cents the page shows', () => {
  // E: a change of 4 milli-nats in entropy rounds to 29, a change of 5 to 30
  assert.deepEqual(gepDecide(judged(), 'p', sig(HUMAN, 1004)), { verdict: 'self', reason: 'behaving like themselves', A: 100, E: 29, dS: 4 });
  assert.deepEqual(gepDecide(judged(), 'p', sig(HUMAN, 1005)), { verdict: 'deviation', reason: 'minor deviation', A: 100, E: 30, dS: 5 });
  // A: this rhythm is 71% like the baseline, that one 70%
  const a71 = [0, 0, 336, 664, 0, 0], a70 = [0, 0, 301, 699, 0, 0];
  assert.equal(Math.round(jsSim(a71, HUMAN) * 100), 71);
  assert.equal(Math.round(jsSim(a70, HUMAN) * 100), 70);
  assert.equal(gepDecide(judged(), 'p', sig(a71, 1000)).verdict, 'self');
  assert.deepEqual(gepDecide(judged(), 'p', sig(a70, 1000)), { verdict: 'deviation', reason: 'minor deviation', A: 70, E: 29, dS: 0 });
});

test('gepDecide: a step-up needs a rhythm change of more than 800 milli-nats since the last message', () => {
  const a70 = [0, 0, 301, 699, 0, 0];
  assert.equal(gepDecide(judged(200), 'p', sig(a70, 1000)).verdict, 'deviation');   // exactly 800: not a step-up
  assert.deepEqual(gepDecide(judged(199), 'p', sig(a70, 1000)), { verdict: 'stepup', reason: 'rapid rhythm change', A: 70, E: 29, dS: 801 });
});

test('gepDecide: a deviation needs E under 60 and A over 50; anything else is an anomaly', () => {
  // E: 214 rounds to 59, 215 to 60 (A stays 100)
  assert.equal(gepDecide(judged(), 'p', sig(HUMAN, 1214)).verdict, 'deviation');
  assert.deepEqual(gepDecide(judged(), 'p', sig(HUMAN, 1215)), { verdict: 'anomaly', reason: 'entropy signature diverges', A: 100, E: 60, dS: 215 });
  // A: 51% like the baseline is a deviation, 50% an anomaly
  const a51 = [0, 0, 28, 972, 0, 0], a50 = [0, 0, 23, 977, 0, 0];
  assert.equal(Math.round(jsSim(a51, HUMAN) * 100), 51);
  assert.equal(Math.round(jsSim(a50, HUMAN) * 100), 50);
  assert.equal(gepDecide(judged(), 'p', sig(a51, 1000)).verdict, 'deviation');
  assert.equal(gepDecide(judged(), 'p', sig(a50, 1000)).verdict, 'anomaly');
  // a scripted, too-regular rhythm (entropy 0) against a human baseline is flagged either way: a step-up when the
  // last message was human (a change of 1000), an anomaly when the last one was scripted too (E is about 100)
  assert.equal(gepDecide(judged(1000), 'p', sig([0, 0, 1000, 0, 0, 0], 0)).verdict, 'stepup');
  assert.equal(gepDecide(judged(0), 'p', sig([0, 0, 1000, 0, 0, 0], 0)).verdict, 'anomaly');
});

test('gepDecide: only a self or warming message moves the baseline, a quarter of the way; every message sets lastH', () => {
  const B = judged();
  gepDecide(B, 'p', sig([0, 0, 336, 664, 0, 0], 1000));                              // self
  // 80x.75=60, 180x.75=135, 320x.75+336x.25=324, 240x.75+664x.25=346, 120x.75=90, 60x.75=45
  assert.deepEqual(B.get('p'), { hist: [60, 135, 324, 346, 90, 45], h: 1000, count: 5, lastH: 1000 });
  const C = judged();
  gepDecide(C, 'p', sig(HUMAN, 1215));                                                // anomaly
  assert.deepEqual(C.get('p'), { hist: HUMAN, h: 1000, count: 4, lastH: 1215 });
  const D = new Map([['p', { hist: [2, 0, 0, 0, 0, 0], h: 2, count: 1, lastH: 2 }]]);
  gepDecide(D, 'p', sig([0, 0, 0, 0, 0, 0], 0));                                     // warming: 2 x .75 = 1.5 rounds to 2
  assert.deepEqual(D.get('p'), { hist: [2, 0, 0, 0, 0, 0], h: 2, count: 2, lastH: 0 });
});

test('the helpers never throw on garbage: each gives its "nothing" answer', () => {
  const circular = {}; circular.self = circular;
  const toxic = { get id() { throw new Error('toxic'); } };
  assert.equal(boundText(toxic), '');
  assert.equal(boundText(null), '');
  assert.equal(boundText(circular), '|||||null');                             // no fields: five empty, bes null
  assert.deepEqual(besHist(null), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(besHist('abc'), [0, 0, 0, 0, 0, 0]);
  assert.equal(shannon(null), 0);
  assert.equal(shannon('ab'), 0);
  const nothing = { h: 0, hist: [0, 0, 0, 0, 0, 0], n: 0, corr: 0, paste: 0, mps: 0 };
  assert.deepEqual(besSummary(null, 5), nothing);
  assert.deepEqual(besSummary({ t: 'abc', chars: 3 }, 5), nothing);
  assert.deepEqual(besSummary(5, 5), nothing);
  assert.equal(besSimilarity(null, [1, 2]), 0);
  assert.equal(besSimilarity([1, 2], 'ab'), 0);
  assert.equal(besSimilarity([1000, 0], [1000, 0, 0]), 0);                     // different lengths
  assert.equal(besSimilarity([1000, 0], [1000, 0]), 1);                       // same length still compares
});

test('the byte helpers never throw either: too short or not bytes gives nothing', () => {
  assert.equal(isBytes(new Uint8Array(3), 3), true);
  assert.equal(isBytes([1, 2], 3), false);
  assert.equal(isBytes([1, 2, 3], 3), true);                                      // exactly enough
  assert.equal(isBytes('abc', 3), false);                                         // a string is not bytes
  assert.equal(isBytes(null, 0), false);
  assert.equal(isBytes({ length: '3' }, 3), false);
  assert.deepEqual(words3([1, 2]), []);
  assert.deepEqual(words3([0, 1, 2]), ['falcon', 'ember', 'cobalt']);              // exactly three bytes is enough
  assert.deepEqual(words3(null), []);
  assert.equal(u64([1, 2, 3, 4, 5, 6, 7]), 0n);                                   // seven bytes is not enough
  assert.equal(u64(null), 0n);
  assert.equal(u64([256, 0, 0, 0, 0, 0, 0, 511]), 255n);                         // each byte counts as its low 8 bits
  assert.equal(u64([-1, 0, 0, 0, 0, 0, 0, 0]), 0xff00000000000000n);
  assert.deepEqual([...concat(new Uint8Array([1]), null, 'ab', new Uint8Array([2]))], [1, 2]);
  assert.equal(sealSeed(null, [0, 0, 0, 0, 0, 0, 0, 3]), 3n);                    // a room half that is not a BigInt counts as 0
  assert.equal(sealSeed(5n, null), 5n);
});

