// roomcase.mjs — fallroom's cost case: what a small group pays for a private paid chat channel, against what opening
// a fallroom costs in staff time (someone hand-carries the invites each session). Every figure is read from a
// sourced basis: the UK median wage (ONS, vendored byte for byte from sjgant80-hub/sovereign-enterprise) and a
// team-chat seat price (data/seat.json, read from the vendor's own UK pricing page, with the date it was read).
// Floors, never top ends: staff time at the median wage with on-costs left out; the seat at its listed price,
// not rising. No price of ours appears: fallroom is MIT.
export const DEFAULTS = Object.freeze({ people: 6, sessionsPerWeek: 5, setupMinutes: 4, years: 3 });
export const WEEKS_PER_YEAR = 52;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const r2 = (x) => Math.round(x * 100) / 100;

// the two figures, or null when either is missing, negative or not a number
export function figures(basis, seat) {
  try {
    const out = { wage: basis.wageMedianHourly.value, seat: seat.value };
    return isNum(out.wage) && isNum(out.seat) ? out : null;
  } catch {
    return null;
  }
}

// the sources, for the page to link
export function sourcesOf(basis, seat) {
  const out = [];
  for (const x of [basis && basis.wageMedianHourly, seat]) {
    if (x && typeof x === 'object' && typeof x.what === 'string' && typeof x.source === 'string') {
      out.push({ what: x.what, value: x.value, unit: x.unit || '', source: x.source });
    }
  }
  return out;
}

/**
 * roomCase(input, basis, seat) -> { ok: true, inputs, basis, rows, total } or { ok: false, why }
 * input: { people, sessionsPerWeek, setupMinutes, years } (missing fields take DEFAULTS)
 * A paid channel: people x seat price x 12 a year. Fallroom: the minutes it takes to open the room, every session,
 * at the median wage. It never throws: garbage in gives a reason.
 */
export function roomCase(input, basis, seat) {
  try {
    const f = figures(basis, seat);
    if (!f) return { ok: false, why: 'the sourced figures could not be read' };
    const x = { ...DEFAULTS, ...(input && typeof input === 'object' ? input : {}) };
    for (const k of ['sessionsPerWeek', 'setupMinutes']) {
      if (!isNum(x[k])) return { ok: false, why: k + ' must be a number, 0 or more' };
    }
    if (!Number.isInteger(x.people) || x.people < 1 || x.people > 50) return { ok: false, why: 'people must be a whole number from 1 to 50' };
    if (!Number.isInteger(x.years) || x.years < 1 || x.years > 10) return { ok: false, why: 'years must be a whole number from 1 to 10' };
    const paid = x.people * f.seat * 12;
    const hours = x.sessionsPerWeek * WEEKS_PER_YEAR * x.setupMinutes / 60;
    const room = hours * f.wage;
    const rows = [];
    for (let y = 1; y <= x.years; y++) rows.push({ year: y, paid: r2(paid), fallroom: r2(room), saved: r2(paid - room) });
    return {
      ok: true,
      inputs: x,
      basis: f,
      setupHoursPerYear: r2(hours),
      // the setup minutes a session at which the two cost the same; null when there are no sessions or no wage
      breakEvenMinutes: x.sessionsPerWeek > 0 && f.wage > 0 ? r2(paid * 60 / (x.sessionsPerWeek * WEEKS_PER_YEAR * f.wage)) : null,
      rows,
      total: { paid: r2(paid * x.years), fallroom: r2(room * x.years), saved: r2((paid - room) * x.years) },
    };
  } catch {
    return { ok: false, why: 'the inputs could not be read' };
  }
}

export default { DEFAULTS, WEEKS_PER_YEAR, figures, sourcesOf, roomCase };
