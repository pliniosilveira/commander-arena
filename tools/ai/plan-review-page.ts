// The page of the blind plan review (tools/ai/plan-review.ts): one HTML file with its data inside, opened from the disk, no server
// and no network. It shows a position and two different plans as A and B, without saying which setup wrote them; the judge picks
// A, B, equal, both bad or skip, and may write a note. The explanations are shown only after the choice, so good writing does not
// sway it. Choices are kept in the browser (localStorage, per review id) and can be exported and imported as JSON. The results tab
// names the setups: how often each was preferred, and its Bradley-Terry strength (the model behind chess-style ratings).
//
// All text from the data is put on the page with textContent, never as HTML.

import type { JudgmentsFile } from './plan-judge-core.ts';
import type { ReviewData } from './plan-review-data.ts';

const STYLE = `
[hidden] { display: none !important; }
:root { color-scheme: light dark; --line: #8884; --soft: #8881; --accent: #2a6df4; }
body { font: 15px/1.45 system-ui, sans-serif; margin: 0 auto; max-width: 1200px; padding: 16px; }
header { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
h1 { font-size: 20px; margin: 0; }
nav button, .choices button, .bar button { font: inherit; padding: 6px 12px; border: 1px solid var(--line);
  border-radius: 6px; background: var(--soft); cursor: pointer; }
nav button[aria-pressed="true"], .choices button[aria-pressed="true"] { background: var(--accent); color: white; }
pre { white-space: pre-wrap; background: var(--soft); border: 1px solid var(--line); border-radius: 6px; padding: 10px;
  max-height: 45vh; overflow: auto; font-size: 13px; }
.plans { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.plan { border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; }
.plan h2 { margin: 0 0 6px; font-size: 17px; }
.why { color: #888; font-style: italic; }
.judge { border: 1px solid var(--accent); border-radius: 8px; padding: 6px 14px; margin-top: 12px; }
.judge h3 { margin: 6px 0; }
.choices, .bar { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0; align-items: center; }
textarea { width: 100%; min-height: 3em; font: inherit; }
table { border-collapse: collapse; margin: 10px 0; }
td, th { border: 1px solid var(--line); padding: 4px 8px; text-align: right; }
td:first-child, th:first-child { text-align: left; }
.muted { color: #888; }
@media (max-width: 700px) { .plans { grid-template-columns: 1fr; } }
`;

const SCRIPT = `
const DATA = JSON.parse(document.getElementById('data').textContent);
// With a judge's verdicts (plan-judge.ts) the page checks the judge: only the pairs it judged, its verdict and reasons shown, and
// the person says whether it is right.
const JUDGE = DATA.judgments || null;
const VERDICTS = {};
if (JUDGE) for (const j of JUDGE.pairs) VERDICTS[j.pair] = j;
const QUEUE = JUDGE
  ? JUDGE.pairs.filter((j) => j.verdict !== 'failed').map((j) => j.pair).sort((x, y) => x - y)
  : DATA.pairs.map((_, i) => i);
const KEY = 'plan-review:' + DATA.id + (JUDGE ? ':judge' : '');
const LABELS = { a: 'A is better', b: 'B is better', equal: 'Equal', bad: 'Both bad', skip: "Can't tell",
  right: 'Judge is right', wrong: 'Judge is wrong', unsure: 'Not sure' };
const VERDICT_WORDS = { a: 'A is better', b: 'B is better', equal: 'Equal', bad: 'Both bad',
  split: 'Split: its readings disagree', failed: 'No answer' };
let state = { at: 0, choices: {} };
// Some browsers keep nothing for a page opened from the disk or a data: address: then the judgments live only while the page is
// open, and the page says so.
let storage = null;
try { storage = window.localStorage; storage.getItem(KEY); } catch (e) { storage = null; }
if (storage) { try { state = Object.assign(state, JSON.parse(storage.getItem(KEY) || '{}')); } catch (e) {} }
const save = () => { if (storage) { try { storage.setItem(KEY, JSON.stringify(state)); } catch (e) {} } };
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const $ = (id) => document.getElementById(id);

function judged() { return Object.keys(state.choices).filter((k) => !['skip', 'unsure'].includes(state.choices[k].choice)).length; }

function renderJudge(j) {
  const box = $('judge');
  box.replaceChildren(el('h3', 'The judge says: ' + VERDICT_WORDS[j.verdict]));
  const names = [...new Set(j.calls.map((c) => c.judge))];
  for (const name of names) {
    const calls = j.calls.filter((c) => c.judge === name);
    const reading = (order) => {
      const c = calls.find((x) => x.order === order);
      return !c ? '-' : c.verdict ? VERDICT_WORDS[c.verdict] : 'failed (' + c.failure + ')';
    };
    box.append(el('p', name + ': reading A first, ' + reading('ab') + '; reading B first, ' + reading('ba') + '.', 'muted'));
    const c = calls.find((x) => x.order === 'ab' && x.text);
    if (!c) continue;
    box.append(el('p', name + "'s reason (" + c.text.confidence + ' confidence): ' + c.text.reason));
    const list = (title, items) => {
      if (!items.length) return;
      box.append(el('div', title, 'muted'));
      const ul = el('ul');
      for (const i of items) ul.append(el('li', i));
      box.append(ul);
    };
    list('Facts it used', c.text.facts);
    list('Mistakes in A', c.text.aProblems);
    list('Mistakes in B', c.text.bProblems);
  }
}

function showReview() {
  const total = QUEUE.length;
  if (total === 0) { $('label').textContent = 'Nothing to show.'; return; }
  state.at = Math.max(0, Math.min(state.at, total - 1));
  const index = QUEUE[state.at];
  const pair = DATA.pairs[index];
  const pos = DATA.positions[pair.position];
  const chosen = state.choices[index];
  $('progress').textContent = 'Pair ' + (state.at + 1) + ' of ' + total + ' · ' + judged() + (JUDGE ? ' checked' : ' judged');
  $('judge').hidden = !JUDGE;
  if (JUDGE) renderJudge(VERDICTS[index]);
  $('label').textContent = pos.label;
  $('board').textContent = pos.board;
  for (const side of ['a', 'b']) {
    const group = pos.groups[pair[side]];
    const box = $('plan-' + side);
    box.replaceChildren(el('h2', 'Plan ' + side.toUpperCase()));
    const list = el('ol');
    for (const m of group.moves) list.append(el('li', m));
    box.append(list);
    if (chosen && group.rationale) box.append(el('p', 'Its explanation: ' + group.rationale, 'why'));
  }
  for (const b of document.querySelectorAll('.choices button')) b.setAttribute('aria-pressed', String(!!chosen && chosen.choice === b.dataset.choice));
  $('note').value = chosen ? chosen.note || '' : '';
  $('hint').textContent = chosen ? 'Choice saved. The explanations are shown now. Next: Enter or the button.'
    : JUDGE ? 'Keys: r (right), w (wrong), n (not sure); Enter for the next pair.'
    : 'Keys: a, b, e (equal), x (both bad), s (skip); Enter for the next pair.';
}

function choose(choice) {
  state.choices[QUEUE[state.at]] = { choice, note: $('note').value };
  save();
  showReview();
}

function go(step) {
  const next = state.at + step;
  if (next < 0 || next >= QUEUE.length) return;
  const here = state.choices[QUEUE[state.at]];
  if (here) here.note = $('note').value;
  state.at = next;
  save();
  showReview();
}

/** Every judgment as arm-against-arm outcomes: 1 the first won, 0.5 equal or both bad. */
function outcomes() {
  const out = [];
  // The judge's verdicts when checking a judge (split ones left out), else the person's choices.
  const source = JUDGE
    ? JUDGE.pairs.filter((j) => ['a', 'b', 'equal', 'bad'].includes(j.verdict)).map((j) => [String(j.pair), { choice: j.verdict }])
    : Object.entries(state.choices);
  for (const [k, c] of source) {
    if (c.choice === 'skip') continue;
    const pair = DATA.pairs[Number(k)];
    if (!pair) continue;
    const pos = DATA.positions[pair.position];
    const A = pos.groups[pair.a].arms, B = pos.groups[pair.b].arms;
    const score = c.choice === 'a' ? 1 : c.choice === 'b' ? 0 : 0.5;
    for (const x of A) for (const y of B) out.push({ x, y, score, bad: c.choice === 'bad' });
  }
  return out;
}

function strengths(n, games) {
  // Bradley-Terry by the MM algorithm, with one virtual draw between every two arms so no strength runs to 0 or infinity.
  const wins = Array(n).fill(0), meet = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { meet[i][j] += 1; wins[i] += 0.5; }
  for (const g of games) { meet[g.x][g.y] += 1; meet[g.y][g.x] += 1; wins[g.x] += g.score; wins[g.y] += 1 - g.score; }
  let p = Array(n).fill(1);
  for (let it = 0; it < 500; it++) {
    const q = p.map((pi, i) => { let d = 0; for (let j = 0; j < n; j++) if (j !== i) d += meet[i][j] / (pi + p[j]); return wins[i] / d; });
    const s = q.reduce((a, b) => a + b, 0) / n; p = q.map((x) => x / s);
  }
  return p;
}

function showResults() {
  const n = DATA.arms.length;
  const games = outcomes();
  const box = $('results');
  box.replaceChildren();
  const reviewed = [...new Set(DATA.positions.flatMap((p) => p.groups.flatMap((g) => g.arms)))].sort((a, b) => a - b);
  if (JUDGE) {
    const checks = Object.values(state.choices).map((c) => c.choice);
    const right = checks.filter((c) => c === 'right').length, wrong = checks.filter((c) => c === 'wrong').length;
    box.append(el('h3', 'Your checks of the judge'));
    box.append(el('p', 'Right ' + right + ', wrong ' + wrong + ', not sure ' + checks.filter((c) => c === 'unsure').length + ' (' + QUEUE.length + ' pairs judged).'
      + (right + wrong ? ' The judge was right in ' + Math.round(100 * right / (right + wrong)) + '% of the pairs you could check.' : '')));
    box.append(el('h3', "The setups by the judge's verdicts"));
    box.append(el('p', 'Every judged pair whose readings agreed; split ones are left out.', 'muted'));
  } else {
    box.append(el('p', judged() + ' pairs judged.'));
  }
  box.append(el('p', 'A verdict between two plans counts for every setup that wrote each plan (setups that wrote the same plan share it).', 'muted'));
  const p = strengths(n, games);
  const ref = p[reviewed[0]] || 1;
  const t = el('table');
  const head = el('tr');
  for (const h of ['Setup', 'Comparisons', 'Preferred', 'Equal', 'Both bad', 'Lost', 'Preferred share', 'Strength vs ' + DATA.arms[reviewed[0]]]) head.append(el('th', h));
  t.append(head);
  const order = [...reviewed].sort((a, b) => p[b] - p[a]);
  for (const i of order) {
    let won = 0, lost = 0, tie = 0, bad = 0;
    for (const g of games) {
      if (g.x !== i && g.y !== i) continue;
      const s = g.x === i ? g.score : 1 - g.score;
      if (g.bad) bad++; else if (s === 1) won++; else if (s === 0) lost++; else tie++;
    }
    const all = won + lost + tie + bad;
    const row = el('tr');
    for (const v of [DATA.arms[i], all, won, tie, bad, lost, all ? Math.round(100 * (won + 0.5 * (tie + bad)) / all) + '%' : '-', (p[i] / ref).toFixed(2)]) row.append(el('td', String(v)));
    t.append(row);
  }
  box.append(t);
  box.append(el('p', 'Strength: how much more often a setup is preferred, against the first setup at 1.00 (2.00: preferred two times in three against it). With few judgments it moves a lot.', 'muted'));
  const h2h = el('table');
  const hr = el('tr'); hr.append(el('th', 'Row against column: preferred-lost'));
  for (const j of reviewed) hr.append(el('th', DATA.arms[j]));
  h2h.append(hr);
  for (const i of reviewed) {
    const row = el('tr'); row.append(el('td', DATA.arms[i]));
    for (const j of reviewed) {
      if (i === j) { row.append(el('td', '·')); continue; }
      let w = 0, l = 0;
      for (const g of games) {
        if (g.x === i && g.y === j) { if (g.score === 1) w++; if (g.score === 0) l++; }
        if (g.x === j && g.y === i) { if (g.score === 0) w++; if (g.score === 1) l++; }
      }
      row.append(el('td', w + '-' + l));
    }
    h2h.append(row);
  }
  box.append(h2h);
  box.append(el('h3', JUDGE ? 'The pairs you checked' : 'Your judgments'));
  const list = el('ol');
  for (const [k, c] of Object.entries(state.choices).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const pair = DATA.pairs[Number(k)]; if (!pair) continue;
    const pos = DATA.positions[pair.position];
    const names = (g) => pos.groups[g].arms.map((a) => DATA.arms[a]).join(', ');
    const verdict = JUDGE && VERDICTS[k] ? ' · judge: ' + VERDICT_WORDS[VERDICTS[k].verdict] : '';
    list.append(el('li', pos.label + ': A = ' + names(pair.a) + '; B = ' + names(pair.b) + verdict + ' → ' + LABELS[c.choice] + (c.note ? ' (' + c.note + ')' : '')));
  }
  box.append(list);
}

function tab(name) {
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed', String(b.dataset.tab === name));
  $('review').hidden = name !== 'review';
  $('results').hidden = name !== 'results';
  if (name === 'results') showResults(); else showReview();
}

function exportJson() {
  const blob = new Blob([JSON.stringify({ review: DATA.id, arms: DATA.arms, pairs: DATA.pairs, choices: state.choices }, null, 1)], { type: 'application/json' });
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'plan-review-' + DATA.id + '.json'; a.click();
}

function importJson(file) {
  file.text().then((text) => {
    const got = JSON.parse(text);
    if (got.review !== DATA.id) { alert('That file is the review of another plan-compare file.'); return; }
    state.choices = got.choices || {}; save(); tab('review');
  });
}

for (const b of document.querySelectorAll('.choices button')) b.addEventListener('click', () => choose(b.dataset.choice));
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => tab(b.dataset.tab));
$('prev').addEventListener('click', () => go(-1));
$('next').addEventListener('click', () => go(1));
$('export').addEventListener('click', exportJson);
$('import').addEventListener('change', (e) => { if (e.target.files[0]) importJson(e.target.files[0]); });
$('note').addEventListener('change', () => { if (state.choices[state.at]) { state.choices[state.at].note = $('note').value; save(); } });
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'TEXTAREA' || $('review').hidden) return;
  const k = (JUDGE ? { r: 'right', w: 'wrong', n: 'unsure' } : { a: 'a', b: 'b', e: 'equal', x: 'bad', s: 'skip' })[e.key];
  if (k) choose(k);
  else if (e.key === 'Enter' || e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
});
if (!storage) document.getElementById('warning').hidden = false;
for (const box of document.querySelectorAll('.choices')) box.hidden = box.dataset.mode !== (JUDGE ? 'judge' : 'review');
if (JUDGE) $('intro').textContent = "A Claude judge compared these plans without knowing which setup wrote them. Check its reasons against the board: is its verdict right? The setups are hidden until the Results tab.";
tab('review');
`;

/** The page, with `data` inside it. */
export function reviewPage(data: ReviewData, judgments?: JudgmentsFile): string {
  if (judgments !== undefined && judgments.review !== data.id) {
    throw new Error('those judgments are of another plan-compare file');
  }
  // Inside a script element only "</script" (and "<!--") can end it early: escaping every "<" keeps the JSON inert.
  const json = JSON.stringify(judgments === undefined ? data : { ...data, judgments }).replace(
    /</g,
    '\\u003c',
  );
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blind plan review</title>
<style>${STYLE}</style>
</head>
<body>
<header>
  <h1>Blind plan review</h1>
  <nav><button type="button" data-tab="review">Review</button> <button type="button" data-tab="results">Results</button></nav>
  <span id="progress" class="muted"></span>
</header>
<main>
<p id="warning" hidden><strong>This browser keeps nothing for this page: export your judgments before you close it.</strong></p>
<section id="review">
  <p class="muted" id="intro">Which plan is the better turn for the player whose turn it is? The setups are hidden until the Results tab.
  The board is what the planner was given: you are the seat it names.</p>
  <h3 id="label"></h3>
  <pre id="board"></pre>
  <div class="plans"><div class="plan" id="plan-a"></div><div class="plan" id="plan-b"></div></div>
  <div class="judge" id="judge" hidden></div>
  <div class="choices" data-mode="judge">
    <button type="button" data-choice="right">Judge is right</button><button type="button" data-choice="wrong">Judge is wrong</button>
    <button type="button" data-choice="unsure">Not sure</button>
  </div>
  <div class="choices" data-mode="review">
    <button type="button" data-choice="a">A is better</button><button type="button" data-choice="b">B is better</button>
    <button type="button" data-choice="equal">Equal</button><button type="button" data-choice="bad">Both bad</button>
    <button type="button" data-choice="skip">Can't tell</button>
  </div>
  <label>Note (optional): <textarea id="note"></textarea></label>
  <div class="bar"><button type="button" id="prev">← Previous</button><button type="button" id="next">Next →</button>
    <span id="hint" class="muted"></span></div>
</section>
<section id="results" hidden></section>
<div class="bar"><button type="button" id="export">Export judgments</button>
  <label>Import judgments <input type="file" id="import" accept="application/json"></label></div>
</main>
<script type="application/json" id="data">${json}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
