// roomcase.test.mjs — fallroom's cost case. Expected values are worked out by hand below from the sourced figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import R, { DEFAULTS, WEEKS_PER_YEAR, figures, sourcesOf, roomCase } from './roomcase.mjs';

const RAW = readFileSync(new URL('./vendor/sovereign-enterprise/data/basis.json', import.meta.url));
const BASIS = JSON.parse(RAW);
const SEAT = JSON.parse(readFileSync(new URL('./data/seat.json', import.meta.url), 'utf8'));
const r2 = (x) => Math.round(x * 100) / 100;

test('the vendored basis is the pinned file; the seat price is the one read from the vendor page', () => {
  assert.equal(createHash('sha256').update(RAW).digest('hex'), '83e9c2effa2f81596dcfa7110f030940032c1910cdf928d27d628ae59d73bb42');
  assert.deepEqual(figures(BASIS, SEAT), { wage: 19.67, seat: 5.75 });
  assert.equal(SEAT.source, 'https://www.salesforce.com/uk/slack/pricing/');
  assert.equal(SEAT.read, '2026-11-11');
  const s = sourcesOf(BASIS, SEAT);
  assert.equal(s.length, 2);
  assert.match(s[0].source, /^https:\/\/www\.ons\.gov\.uk\//);
  assert.equal(s[1].value, 5.75);
  assert.equal(s[1].unit, 'GBP per user per month');
  assert.deepEqual(sourcesOf(null, null), []);
  assert.deepEqual(sourcesOf({ wageMedianHourly: { what: 1, source: 'x' } }, { what: 'w' }), []);   // not a source unless both are text
});

test('figures: null when either figure is missing, negative or not a number', () => {
  assert.equal(figures(null, SEAT), null);
  assert.equal(figures(BASIS, null), null);
  assert.equal(figures(BASIS, { value: -1 }), null);
  assert.equal(figures(BASIS, { value: '5' }), null);
  assert.equal(figures({ wageMedianHourly: { value: NaN } }, SEAT), null);
  assert.deepEqual(figures({ wageMedianHourly: { value: 0 } }, { value: 0 }), { wage: 0, seat: 0 });
});

test('the defaults are what the page starts from', () => {
  assert.deepEqual(DEFAULTS, { people: 6, sessionsPerWeek: 5, setupMinutes: 4, years: 3 });
  assert.equal(WEEKS_PER_YEAR, 52);
  assert.deepEqual(roomCase({}, BASIS, SEAT).inputs, DEFAULTS);
});

test('a case worked by hand: 6 people, 5 sessions a week, 4 minutes to open the room, 3 years', () => {
  const c = roomCase({}, BASIS, SEAT);
  assert.equal(c.ok, true);
  // paid: 6 x 5.75 x 12 = 414.00 a year; fallroom: 5 x 52 x 4 / 60 = 17.333 hours x 19.67 = 340.95 a year
  assert.equal(c.setupHoursPerYear, r2(5 * 52 * 4 / 60));
  // break-even: 414 x 60 / (5 x 52 x 19.67) = 4.857 minutes a session
  assert.equal(c.breakEvenMinutes, r2(414 * 60 / (5 * 52 * 19.67)));
  assert.equal(roomCase({ sessionsPerWeek: 0 }, BASIS, SEAT).breakEvenMinutes, null);
  assert.equal(roomCase({}, { wageMedianHourly: { value: 0 } }, SEAT).breakEvenMinutes, null);
  assert.equal(roomCase({ sessionsPerWeek: 0.5 }, BASIS, SEAT).breakEvenMinutes, r2(414 * 60 / (0.5 * 52 * 19.67)));
  assert.deepEqual(c.rows[0], { year: 1, paid: 414, fallroom: r2(5 * 52 * 4 / 60 * 19.67), saved: r2(414 - 5 * 52 * 4 / 60 * 19.67) });
  assert.equal(c.rows.length, 3);
  assert.deepEqual(c.rows[2], { ...c.rows[0], year: 3 });                 // the seat at its listed price, not rising
  assert.deepEqual(c.total, { paid: 1242, fallroom: r2(3 * 5 * 52 * 4 / 60 * 19.67), saved: r2(3 * (414 - 5 * 52 * 4 / 60 * 19.67)) });
});

test('it can come out against fallroom: a bigger setup cost than the seats is shown as a negative saving', () => {
  const c = roomCase({ people: 2, sessionsPerWeek: 10, setupMinutes: 10 }, BASIS, SEAT);
  // paid: 2 x 5.75 x 12 = 138; fallroom: 10 x 52 x 10 / 60 = 86.667 h x 19.67 = 1704.73
  assert.equal(c.rows[0].paid, 138);
  assert.ok(c.rows[0].saved < 0);
  assert.equal(c.rows[0].saved, r2(138 - 10 * 52 * 10 / 60 * 19.67));
});

test('the edges: no setup time costs nothing; 1 person and 50 people, 1 year and 10 years all run', () => {
  assert.equal(roomCase({ setupMinutes: 0 }, BASIS, SEAT).rows[0].fallroom, 0);
  assert.equal(roomCase({ sessionsPerWeek: 0 }, BASIS, SEAT).rows[0].fallroom, 0);
  assert.equal(roomCase({ people: 1 }, BASIS, SEAT).rows[0].paid, 69);
  assert.equal(roomCase({ people: 50 }, BASIS, SEAT).rows[0].paid, 3450);
  assert.equal(roomCase({ years: 1 }, BASIS, SEAT).rows.length, 1);
  assert.equal(roomCase({ years: 10 }, BASIS, SEAT).rows.length, 10);
});

test('garbage in gives a reason, never a throw', () => {
  const why = (input, b = BASIS, s = SEAT) => roomCase(input, b, s).why;
  assert.equal(why({}, {}, SEAT), 'the sourced figures could not be read');
  for (const k of ['sessionsPerWeek', 'setupMinutes']) {
    assert.equal(why({ [k]: -1 }), k + ' must be a number, 0 or more');
    assert.equal(why({ [k]: '5' }), k + ' must be a number, 0 or more');
  }
  for (const p of [0, 51, 2.5, '6']) assert.equal(why({ people: p }), 'people must be a whole number from 1 to 50');
  for (const y of [0, 11, 2.5, '3']) assert.equal(why({ years: y }), 'years must be a whole number from 1 to 10');
  assert.equal(roomCase({ people: 1 }, BASIS, SEAT).ok, true);
  assert.equal(roomCase({ people: 50, years: 10 }, BASIS, SEAT).ok, true);
  assert.deepEqual(roomCase('ab', BASIS, SEAT).inputs, DEFAULTS);         // a string's characters never become inputs
  assert.equal(roomCase(null, BASIS, SEAT).ok, true);
  const toxic = { get people() { throw new Error('boom'); } };
  assert.deepEqual(roomCase(toxic, BASIS, SEAT), { ok: false, why: 'the inputs could not be read' });
  assert.equal(typeof R.roomCase, 'function');
});
