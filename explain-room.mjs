// explain-room.mjs — wires fallroom's explainer: the gate counts come from receipts/witness.json and the cost case is
// computed by roomcase.mjs from the sourced figures and the reader's own inputs. build.mjs embeds the receipt and the
// figures in the page (#room-data), and CI checks they match the files, so the explainer makes no network call:
// fallroom's privacy tripwire counts every request. Nothing measured is typed; everything reaches the page through
// textContent.
import { roomCase, sourcesOf } from './roomcase.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const money = (x) => (x < 0 ? '−£' : '£') + Math.round(Math.abs(x)).toLocaleString('en-GB');
const DATA = (() => { try { return JSON.parse(document.getElementById('room-data').textContent); } catch { return null; } })();

async function gate() {
  const out = $('ex-gate');
  if (!out) return;
  try {
    const r = DATA.receipt;
    const ign = Array.isArray(r.ignored) ? r.ignored.length : 0, surv = Array.isArray(r.survived) ? r.survived.length : 0;
    out.textContent = r.killed + ' of ' + r.total + ' deliberate changes to kernel.mjs were caught by its tests'
      + (ign ? ', ' + ign + ' reviewed as equivalent, ' + (ign === 1 ? 'with a written reason' : 'each with a written reason') : '') + ', ' + surv + ' survived'
      + (r.capped ? ' (CAPPED: not every change was tried)' : ', every change tried') + '. witness ' + (r.witness && r.witness.tag)
      + ', kernel SHA-256 ' + String(r.kernelSha256).slice(0, 12) + '…';
  } catch { out.textContent = 'The gate receipt could not be read; open receipts/witness.json directly.'; }
}

const FIELDS = [['rc-people', 'people'], ['rc-sessions', 'sessionsPerWeek'], ['rc-setup', 'setupMinutes'], ['rc-years', 'years']];
let BASIS = null, SEAT = null;
function run() {
  if (!BASIS || !SEAT) return;
  const input = {};
  for (const [id, key] of FIELDS) { const v = $(id).value; input[key] = v === '' ? NaN : Number(v); }
  const r = roomCase(input, BASIS, SEAT);
  if (!r.ok) { $('rc-why').textContent = 'Check the inputs: ' + r.why; $('rc-big').textContent = ''; $('rc-rows').replaceChildren(); return; }
  $('rc-why').textContent = '';
  const t = r.total;
  $('rc-big').textContent = (t.saved >= 0
    ? 'Fallroom saves about ' + money(t.saved) + ' over ' + r.inputs.years + ' year' + (r.inputs.years === 1 ? '' : 's') + ' against paid seats for this group.'
    : 'On these numbers fallroom costs about ' + money(-t.saved) + ' more than paid seats over ' + r.inputs.years + ' year' + (r.inputs.years === 1 ? '' : 's') + ', in the time it takes to open the room.')
    + (r.breakEvenMinutes === null ? '' : ' The two cost the same at ' + r.breakEvenMinutes.toLocaleString('en-GB') + ' minutes of setup a session.');
  $('rc-rows').replaceChildren(...r.rows.map((y) => { const tr = el('tr'); for (const v of [String(y.year), money(y.paid), money(y.fallroom), money(y.saved)]) tr.append(el('td', v)); return tr; }));
}
async function costCase() {
  if (!$('rc-people')) return;
  for (const [id] of FIELDS) $(id).addEventListener('input', run);
  try {
    BASIS = DATA.basis; SEAT = DATA.seat;
    const p = $('rc-sources'); p.replaceChildren(document.createTextNode('Sources: '));
    sourcesOf(BASIS, SEAT).forEach((x, i) => {
      if (i) p.append(document.createTextNode('; '));
      const a = el('a', String(x.what).split(' — ')[0]); a.href = x.source; p.append(a, document.createTextNode(' (' + x.value + (x.unit ? ' ' + x.unit : '') + ')'));
    });
    run();
  } catch { $('rc-why').textContent = 'The sourced figures could not be read, so no figure is shown.'; }
}

// after the page's own room code has booted, so the explainer never competes with it
const go = () => { gate(); costCase(); };
if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
