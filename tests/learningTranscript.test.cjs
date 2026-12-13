const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const fixture = require('./fixtures/transcript-cme.json');
const clone = value => JSON.parse(JSON.stringify(value));

function load(file, imports, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, AbortController, Date, Error, console: { error() {} },
    require: id => id in imports ? imports[id] : require(id), ...globals });
  return exports;
}
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
}
function text(node) {
  if (node == null || typeof node === 'boolean') return '';
  return typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
}
function detailValue(node, label) {
  const field = nodes(node).find(n => n.type === 'div' &&
    nodes(n).some(child => child.type === 'dt' && text(child) === label) &&
    nodes(n).filter(child => child.type === 'dt').length === 1);
  return text(nodes(field).find(n => n.type === 'dd'));
}
function collapsedText(node) {
  if (!node || typeof node !== 'object') return text(node);
  if (Array.isArray(node)) return node.map(collapsedText).join('');
  return node.type === 'details' ? '' : collapsedText(node.props?.children);
}
// As in existing regression tests, execute transpiled components with a small
// hook harness. Effects run after render; event updates batch until render.
function hooks() {
  const slots = []; let cursor = 0; let pending = [];
  return {
    react: {
      useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
      useRef(initial) { return slots[cursor++] ??= { current: initial }; },
      useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((v, n) => !Object.is(v, slots[i].deps[n]))) {
        pending.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, effect: fn, cleanup: fn() }; });
      } },
    },
    render(fn) { cursor = 0; const tree = fn(); const effects = pending; pending = []; effects.forEach(fn => fn()); return tree; },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
    replay() { slots.forEach(slot => { if (slot?.effect) { slot.cleanup?.(); slot.cleanup = slot.effect(); } }); },
  };
}
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const evidenceModule = load('src/components/users/TranscriptCmeEvidence.tsx', {});
const Summary = load('src/components/users/TranscriptAnnualSummary.tsx', { '../ui/Button': { default: 'button' } }).default;
function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return expand(node.type(node.props));
  return { ...node, props: { ...node.props, children: expand(node.props?.children) } };
}
function transcript() {
  const h = hooks(); const calls = []; let userId = 7;
  const component = load('src/components/users/LearningTranscript.tsx', {
    react: h.react,
    '../../api/transcriptAPI': { fetchTranscriptDetails: (...args) => new Promise((resolve, reject) => calls.push({ args, resolve, reject })) },
    '../ui/Panel': { default: 'section' }, '../ui/Button': { default: 'button' },
    './TranscriptAnnualSummary': { default: Summary }, './TranscriptCmeEvidence': evidenceModule,
  }).default;
  const ui = {
    calls,
    render: () => expand(h.render(() => component({ userId }))),
    change(label, value) { nodes(ui.render()).find(n => n.props?.['aria-label'] === label).props.onChange({ target: { value } }); return ui.render(); },
    click(label) { nodes(ui.render()).find(n => n.type === 'button' && text(n) === label).props.onClick(); return ui.render(); },
    learner(id) { userId = id; return ui.render(); },
    summary: () => nodes(ui.render()).find(n => n.props?.['aria-label']?.endsWith('annual CME summary')),
    rows: () => nodes(ui.render()).filter(n => n.type === 'tr' && n.key != null),
    years: () => nodes(nodes(ui.render()).find(n => n.props?.['aria-label'] === 'Completion Year')).filter(n => n.type === 'option').map(n => n.props.value),
    unmount: () => h.unmount(), replay: () => h.replay(),
  };
  ui.render(); return ui;
}
function response(year = 2026, total = 40, records = clone(fixture.transcript)) {
  return { transcript: records, cme: { selectedYear: year, availableYears: [2026, 2025], annualSummary: year == null ? null : {
    status: 'available', year, openingCredits: year === 2025 ? total : 0,
    awardedCredits: year === 2025 ? 0 : total, totalCredits: total, targetCredits: 50,
  } } };
}
async function ready(ui, data = response(null)) { ui.calls.at(-1).resolve(data); await flush(); ui.render(); }
async function cmeYear(ui, year = '2026', data = response()) {
  ui.change('Training filter', 'CME'); ui.change('Completion Year', year); await ready(ui, data);
}

test('initial transcript loading and ten-module synthetic scenario show authoritative 40 / 50', async () => {
  const ui = transcript();
  assert.equal(ui.calls.length, 1); assert.equal(ui.calls[0].args[0], 7); assert.equal(ui.calls[0].args[1], undefined);
  assert.ok(nodes(ui.render()).some(n => n.props?.role === 'status' && text(n).includes('Loading transcript')));
  await ready(ui); await cmeYear(ui);
  assert.equal(ui.rows().length, 10);
  assert.match(text(ui.summary()), /40 \/ 50 credits/);
  assert.match(text(ui.summary()), /Opening balance: 0 · Recorded awards: 40 · Remaining credits: 10/);
  assert.equal(nodes(ui.render()).find(n => n.type === 'progress').props.value, 40);
  assert.equal(ui.rows().filter(row => nodes(row).filter(n => n.type === 'td')[7].props.children === '5').length, 8);
  assert.equal(ui.rows().filter(row => nodes(row).filter(n => n.type === 'td')[7].props.children === '0').length, 2);
  assert.match(text(ui.render()), /Latest Completion/);
});

test('opening balance-only 2025 keeps summary visible with no completion rows', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui, '2025', response(2025, 50));
  assert.equal(ui.rows().length, 0); assert.match(text(ui.render()), /No training records found/);
  assert.match(text(ui.summary()), /50 \/ 50 credits/); assert.match(text(ui.summary()), /Opening balance: 50 · Recorded awards: 0/);
});

test('summary is independent of search, row contributions, hidden completions and award-only years', async () => {
  const ui = transcript(); await ready(ui);
  const data = response(2026, 47);
  data.transcript[0].completedAt = '2024-06-01T12:00:00Z';
  data.cme.availableYears.push(2023);
  await cmeYear(ui, '2026', data);
  assert.equal(ui.rows().length, 9); assert.match(text(ui.summary()), /47 \/ 50/);
  ui.change('Search transcript', 'no matching title');
  assert.equal(ui.rows().length, 0); assert.match(text(ui.summary()), /47 \/ 50/);
  assert.equal(ui.calls.length, 2);
  ui.change('Completion Year', '2023'); await ready(ui, response(2023, 5));
  assert.match(text(ui.summary()), /5 \/ 50/); assert.equal(ui.rows().length, 0);
});

test('historical zero markers preserve unknown individual amounts and missing immutable snapshots', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui);
  const row = ui.rows().at(-1); const value = text(row);
  assert.match(value, /Historical credit record/); assert.match(value, /Recorded years: 2025/);
  assert.match(value, /zero marker does not establish the original award amount/);
  assert.equal(detailValue(row, 'Original credited score'), 'Unavailable');
  assert.equal(detailValue(row, 'Original credited completion'), 'Unavailable');
  assert.ok(detailValue(row, 'Ledger recorded at'));
  assert.match(detailValue(row, 'Recorded amount'), /ledger contribution: 0. Individual historical amount unknown/);
  assert.ok(nodes(row).some(n => n.type === 'details'));
  assert.ok(nodes(row).some(n => n.type === 'summary' && text(n) === 'Credit record details'));
});

test('same-year and cross-year retakes display original award once, independently of retained score', async () => {
  const records = clone(fixture.transcript).slice(0, 2);
  records[0].completedAt = '2026-09-01T12:00:00Z'; records[0].score = 65; records[0].cme.latestResult = 'failed';
  records[1].cme.records[0].year = 2025; records[1].cme.selectedYearCredits = 0;
  const ui = transcript(); await ready(ui); await cmeYear(ui, '2026', response(2026, 5, records));
  const [sameYear, crossYear] = ui.rows();
  assert.match(text(sameYear), /65.0%5Award recorded/);
  assert.match(text(sameYear), /Below passing score on retained result/);
  assert.equal(detailValue(sameYear, 'Original credited score'), '85%');
  assert.equal(detailValue(sameYear, 'Recorded amount'), '5 credits');
  assert.match(text(sameYear), /Recorded years: 2026/);
  assert.equal(nodes(sameYear).filter(n => n.type === 'li').length, 1);
  assert.match(text(crossYear), /0Award recordedRecorded years: 2025/);
  assert.equal(detailValue(crossYear, 'Recorded amount'), '5 credits');
});

test('multiple and unexpected ledger records preserve every amount, snapshot and warning for review', async () => {
  const records = clone(fixture.transcript).slice(0, 1);
  records[0].cme.evidenceStatus = 'multiple_records';
  records[0].cme.warnings = ['multiple_lifetime_records', 'unexpected_ledger_amount', 'current_metadata_not_cme', 'module_archived', 'module_metadata_unavailable'];
  records[0].cme.records.push({ ledgerId: 22, year: 2025, creditsAwarded: -2, kind: 'unexpected',
    recordedAt: null, creditedScore: null, creditedCompletionAt: null });
  const ui = transcript(); await ready(ui); await cmeYear(ui, '2026', response(2026, 3, records));
  const row = ui.rows()[0];
  assert.match(text(row), /Credit records require review/); assert.match(text(row), /Recorded years: 2026, 2025/);
  assert.match(text(row), /-2 credits \(requires review\)/);
  assert.equal(nodes(row).filter(n => n.type === 'li').length, 2);
  assert.match(text(row), /Current module information differs/); assert.match(text(row), /module is archived/);
  assert.match(text(row), /Current module information is unavailable/);
});

test('unknown credit values stay unavailable while known no-award values remain zero', async () => {
  const records = clone(fixture.transcript).slice(0, 3);
  records[0].cme = { ...records[0].cme, evidenceStatus: 'no_award_record', selectedYearCredits: 0, records: [], latestResult: 'failed' };
  records[1].cme = { ...records[1].cme, applicability: 'unknown', evidenceStatus: 'unknown', selectedYearCredits: null, records: [] };
  delete records[2].cme;
  const ui = transcript(); await ready(ui); await cmeYear(ui, '2026', response(2026, 0, records));
  const cells = ui.rows().map(row => nodes(row).filter(n => n.type === 'td'));
  assert.equal(text(cells[0][7]), '0'); assert.match(text(cells[0][8]), /No credit award found/);
  assert.match(text(cells[0][8]), /Below passing score/);
  for (const i of [1, 2]) { assert.equal(text(cells[i][7]), 'Unavailable'); assert.match(text(cells[i][8]), /Credit information unavailable/); }
});

test('annual totals above 50 stay uncapped while progress caps and remaining credits floor at zero', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui, '2026', response(2026, 65));
  assert.match(text(ui.summary()), /65 \/ 50 credits · Target met/);
  assert.match(text(ui.summary()), /Remaining credits: 0/);
  assert.equal(nodes(ui.summary()).find(n => n.type === 'progress').props.value, 50);
});

test('unavailable, missing and wrong-year summaries never fall back to row sums or zero; summary retry works', async () => {
  for (const summary of [null, { ...response().cme.annualSummary, status: 'unavailable', totalCredits: null }, { ...response().cme.annualSummary, year: 2025 }]) {
    const ui = transcript(); await ready(ui);
    const data = response(); data.cme.annualSummary = summary;
    await cmeYear(ui, '2026', data);
    assert.match(text(ui.summary()), /Annual CME total unavailable/);
    assert.doesNotMatch(text(ui.summary()), /40 \/ 50|0 \/ 50/);
    assert.equal(ui.rows().length, 10);
    ui.click('Retry annual CME total'); await ready(ui, response());
    assert.match(text(ui.summary()), /40 \/ 50/);
  }
});

test('older backend responses retain completion fields, search and unknown credit evidence', async () => {
  const old = { transcript: clone(fixture.transcript).map(({ cme, ...row }) => row) };
  old.transcript[0].displayId = null;
  const ui = transcript(); await ready(ui, old);
  assert.deepEqual(ui.years(), ['', 2026]);
  await cmeYear(ui, '2026', old);
  assert.match(text(ui.summary()), /Annual CME total unavailable/);
  assert.equal(ui.rows().length, 10);
  assert.match(text(ui.rows()[0]), /Credit information unavailable/);
  ui.change('Search transcript', ' SYNTHETIC MODULE 1 ');
  assert.equal(ui.rows().length, 2);
  ui.change('Search transcript', 'example-2'); assert.equal(ui.rows().length, 1);
});

test('All Years shows lifetime recorded amounts and historical unknowns without annual totals', async () => {
  const ui = transcript(); await ready(ui);
  ui.change('Training filter', 'CME');
  assert.equal(ui.calls.length, 1); assert.equal(ui.summary(), undefined);
  assert.match(text(ui.render()), /Recorded Credits/); assert.match(text(ui.render()), /Select a year/);
  assert.match(text(ui.rows()[0]), /5 credits/); assert.match(text(ui.rows()[0]), /Recorded years: 2026/);
  assert.match(text(ui.rows().at(-1)), /Historical amount unknown/);
  await cmeYear(ui); ui.change('Completion Year', '');
  assert.equal(ui.calls.at(-1).args[1], undefined); await ready(ui);
  assert.equal(ui.summary(), undefined);
});

test('All Programs, non-CME and exam views preserve columns, order, scores, specialization and attempts', async () => {
  const records = clone(fixture.transcript).slice(0, 2);
  records[0] = { ...records[0], recordId: 'exam-1', displayId: null, type: 'Exam', attemptNumber: 2, training: 'ACT', specializations: ['Emergency'],
    cme: { ...records[0].cme, applicability: 'not_applicable', evidenceStatus: 'not_applicable', records: [] } };
  records[1].training = 'Basic';
  const ui = transcript(); await ready(ui, response(null, 0, records));
  assert.equal(ui.rows().length, 2); assert.match(text(ui.rows()[0]), /Exam · Attempt 2ACTEmergency/);
  assert.equal(ui.rows()[0].key, 'exam-1'); assert.match(text(ui.render()), /Recorded Completion/);
  assert.equal(nodes(ui.render()).filter(n => n.type === 'th').length, 7);
  assert.equal(ui.summary(), undefined);
  ui.change('Training filter', 'ACT'); assert.equal(ui.rows().length, 1);
  ui.change('Training filter', 'Basic'); assert.equal(ui.rows().length, 1);
  assert.equal(nodes(ui.render()).filter(n => n.type === 'th').length, 7);
  assert.equal(ui.calls.length, 1);
});

for (const [zone, completedAt, localYear, utcYear] of [
  ['America/Los_Angeles', '2026-01-01T00:30:00Z', 2025, 2026],
  ['Africa/Nairobi', '2025-12-31T22:30:00Z', 2026, 2025],
]) {
  test(`${zone}: local completion year and UTC backend year remain accessible and use different policies`, async () => {
    const previous = process.env.TZ; process.env.TZ = zone;
    try {
      assert.equal(new Date(completedAt).getFullYear(), localYear);
      const records = clone(fixture.transcript).slice(0, 1); records[0].completedAt = completedAt;
      const data = response(null, 0, records); data.cme.availableYears = [utcYear, 2024];
      const ui = transcript(); await ready(ui, data);
      assert.deepEqual(ui.years(), ['', ...[...new Set([localYear, utcYear, 2024])].sort((a, b) => b - a)]);
      await cmeYear(ui, String(localYear), response(localYear, 0, records));
      assert.equal(ui.rows().length, 1);
      assert.equal(ui.calls.at(-1).args[1], localYear);
      ui.change('Completion Year', String(utcYear)); await ready(ui, response(utcYear, 5, records));
      assert.equal(ui.rows().length, 0); assert.match(text(ui.summary()), /5 \/ 50/);
    } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
  });
}

test('year changes hide previous totals and amounts immediately, ignore late successes and cancel superseded requests', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui);
  const immediate = ui.change('Completion Year', '2025');
  assert.doesNotMatch(text(immediate), /40 \/ 50/); assert.match(text(immediate), /Loading annual CME total/);
  assert.match(text(ui.rows()[0] ?? immediate), /Unavailable|Loading/);
  ui.change('Completion Year', '2026');
  const old = ui.calls.at(-2); assert.equal(old.args[2].aborted, true);
  await ready(ui, response(2026, 45));
  old.resolve(response(2025, 50)); await flush();
  assert.match(text(ui.summary()), /45 \/ 50/); assert.doesNotMatch(text(ui.summary()), /50 \/ 50/);
});

test('obsolete errors and successes cannot clear loading, replace current errors, or overwrite recovery', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui);
  ui.change('Completion Year', '2025'); const older = ui.calls.at(-1);
  ui.change('Completion Year', '2026'); const newer = ui.calls.at(-1);
  older.reject(new Error('old')); await flush();
  assert.match(text(ui.render()), /Loading transcript/); assert.equal(nodes(ui.render()).some(n => n.props?.role === 'alert'), false);
  newer.reject(new Error('new')); await flush();
  assert.match(text(ui.render()), /Displayed completion records may be outdated/);
  assert.match(text(ui.summary()), /Annual CME total unavailable/);
  assert.equal(text(nodes(ui.rows()[0]).filter(n => n.type === 'td')[7]), 'Unavailable');
  ui.click('Retry transcript'); const superseded = ui.calls.at(-1);
  ui.change('Completion Year', '2025'); ui.calls.at(-1).reject(new Error('latest')); await flush();
  superseded.resolve(response(2026, 99)); await flush();
  assert.ok(nodes(ui.render()).some(n => n.props?.role === 'alert'));
  ui.click('Retry transcript'); await ready(ui, response(2025, 50));
  assert.equal(nodes(ui.render()).some(n => n.props?.role === 'alert'), false);
  assert.match(text(ui.summary()), /50 \/ 50/);
});

test('learner changes immediately hide prior learner data, reject stale completion and allow error recovery', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui);
  ui.change('Completion Year', '2025'); const old = ui.calls.at(-1);
  const immediate = ui.learner(8);
  assert.doesNotMatch(text(immediate), /Synthetic module|40 \/ 50/);
  assert.equal(old.args[2].aborted, true);
  ui.calls.at(-1).reject(new Error('new learner failed')); await flush();
  old.resolve(response(2025, 50)); await flush();
  assert.doesNotMatch(text(ui.render()), /Synthetic module|50 \/ 50/);
  assert.match(text(ui.render()), /Unable to load transcript/);
  ui.click('Retry transcript'); await ready(ui, response(2025, 0, []));
  assert.equal(ui.calls.at(-1).args[0], 8);
  assert.match(text(ui.summary()), /0 \/ 50/);
});

test('initial load failure has accessible retry without empty-success wording', async () => {
  const ui = transcript(); ui.calls[0].reject(new Error('offline')); await flush();
  assert.ok(nodes(ui.render()).some(n => n.props?.role === 'alert'));
  assert.match(text(ui.render()), /Training records unavailable/); assert.doesNotMatch(text(ui.render()), /No training records found/);
  ui.click('Retry transcript'); await ready(ui);
  assert.equal(ui.rows().length, 10); assert.equal(nodes(ui.render()).some(n => n.props?.role === 'alert'), false);
});

test('unmount aborts requests and ignores late success/failure; effect replay remains safe', async () => {
  for (const fail of [true, false]) {
    const ui = transcript(); ui.unmount();
    assert.equal(ui.calls[0].args[2].aborted, true);
    if (fail) ui.calls[0].reject(new Error('late')); else ui.calls[0].resolve(response());
    await flush(); assert.equal(ui.rows().length, 0);
    assert.equal(nodes(ui.render()).some(n => n.props?.role === 'alert'), false);
  }
  const ui = transcript(); ui.replay();
  assert.equal(ui.calls[0].args[2].aborted, true);
  await ready(ui); ui.calls[0].resolve(response(2026, 99, [])); await flush();
  assert.equal(ui.rows().length, 10);
});

test('API keeps array-returning helper compatible and detailed helper forwards year, auth and cancellation', async () => {
  const calls = []; const controller = new AbortController();
  const api = load('src/api/transcriptAPI.ts', {
    '@/utils/auth': { default: { getToken: () => 'synthetic' } }, '@/utils/globalVariables': { apiPrefix: '/test-api' },
  }, { fetch: async (...args) => { calls.push(args); return { ok: true, json: async () => clone(fixture) }; } });
  assert.equal((await api.fetchTranscript(7)).length, 10);
  assert.equal(calls[0][0], '/test-api/users/7/transcript');
  assert.equal((await api.fetchTranscriptDetails(7, 2026, controller.signal)).cme.annualSummary.totalCredits, 40);
  assert.equal(calls[1][0], '/test-api/users/7/transcript?cmeYear=2026');
  assert.equal(calls[1][1].signal, controller.signal); assert.equal(calls[1][1].headers.Authorization, 'Bearer synthetic');
});

test('API failures and cancellation propagate to the lifecycle instead of returning misleading empty data', async () => {
  for (const failure of ['http', 'abort']) {
    const api = load('src/api/transcriptAPI.ts', {
      '@/utils/auth': { default: { getToken: () => 'synthetic' } }, '@/utils/globalVariables': { apiPrefix: '/test-api' },
    }, { fetch: async () => { if (failure === 'abort') throw new Error('aborted'); return { ok: false }; } });
    await assert.rejects(api.fetchTranscriptDetails(7), /Failed to fetch transcript|aborted/);
  }
});

test('an old rejected request cannot replace the latest year error or clear its loading state', async () => {
  const ui = transcript(); await ready(ui);
  ui.change('Completion Year', '2025'); const old = ui.calls.at(-1);
  ui.change('Completion Year', '2026'); const latest = ui.calls.at(-1);
  latest.reject(new Error('latest failed')); await flush();
  const message = text(nodes(ui.render()).find(n => n.props?.role === 'alert'));
  old.reject(new Error('old failed')); await flush();
  assert.equal(text(nodes(ui.render()).find(n => n.props?.role === 'alert')), message);
  ui.click('Retry transcript'); const ignored = ui.calls.at(-1);
  ui.change('Completion Year', '2025');
  ignored.resolve(response(2026, 99)); await flush();
  assert.match(text(ui.render()), /Loading transcript/);
  assert.equal(nodes(ui.render()).some(n => n.props?.role === 'alert'), false);
});

test('single unexpected amounts require review; known non-applicable records stay distinct from unknown', () => {
  const data = clone(fixture.transcript[0].cme);
  data.evidenceStatus = 'unknown'; data.records[0].kind = 'unexpected'; data.records[0].creditsAwarded = -3;
  assert.match(text(expand(evidenceModule.default({ evidence: data }))), /Credit records require review/);
  assert.match(evidenceModule.lifetimeCreditText(data), /-3 credits \(requires review\)/);
  assert.equal(evidenceModule.selectedYearCreditText({ ...data, applicability: 'not_applicable' }, true), '—');
  assert.equal(evidenceModule.lifetimeCreditText({ ...data, applicability: 'not_applicable' }), '—');
  assert.equal(evidenceModule.selectedYearCreditText({ ...data, applicability: 'unknown', selectedYearCredits: 0 }, true), 'Unavailable');
});

test('profile integration isolates transcript failures and keys transcript by learner, ignoring obsolete profile responses', async () => {
  const h = hooks(); const profiles = []; let userId = '7';
  const imports = {
    react: h.react,
    'react-router-dom': { useParams: () => ({ userId }), useNavigate: () => () => {} },
    '../utils/auth': { default: { isSuperAdmin: () => false, getRoleId: () => 2, getProfile: () => ({}) } },
    '../api/usersAPI': { fetchUserById: id => new Promise(resolve => profiles.push({ id, resolve })), getLearningProgress: async () => null },
    '../api/credentialsAPI': { fetchEarnedSpecializations: async () => null },
    '../api/organizationsAPI': { fetchAllOrganizations: async () => [] },
    '../api/countriesAPI': { fetchAllCountries: async () => [] },
    '../api/rolesAPI': { fetchAllRoles: async () => [] },
  };
  for (const file of ['../components/ui/PageContainer', '../components/ui/Panel', '../components/LoadingSpinner/LoadingSpinner',
    '../components/users/LearningProgressCard', '../components/users/StudentCredentialsCard', '../components/users/LearningTranscript', '../components/Common/SearchableOrganizationPicker'])
    imports[file] = { default: file };
  const Page = load('src/pages/UserDetailsPage.tsx', imports).default;
  const render = () => h.render(Page);
  render(); profiles[0].resolve({ id: 7, first_name: 'Synthetic A' }); await flush();
  let tree = render();
  assert.match(text(tree), /Synthetic A/);
  let transcriptNode = nodes(tree).find(n => n.type === '../components/users/LearningTranscript');
  assert.equal(transcriptNode.props.userId, 7); assert.equal(transcriptNode.key, '7');
  userId = '8'; tree = render();
  assert.doesNotMatch(text(tree), /Synthetic A/);
  assert.equal(nodes(tree).some(n => n.type === '../components/users/LearningTranscript'), false);
  userId = '9'; render();
  profiles[2].resolve({ id: 9, first_name: 'Synthetic C' }); await flush();
  profiles[1].resolve({ id: 8, first_name: 'Synthetic B' }); await flush();
  tree = render(); assert.match(text(tree), /Synthetic C/); assert.doesNotMatch(text(tree), /Synthetic B/);
  transcriptNode = nodes(tree).find(n => n.type === '../components/users/LearningTranscript');
  assert.equal(transcriptNode.props.userId, 9); assert.equal(transcriptNode.key, '9');
});

test('explanations follow the selected view without making filter requests', async () => {
  const ui = transcript(); await ready(ui);
  assert.match(text(ui.render()), /Not a complete attempt history. Non-CME modules may show the retained highest-scoring result/);
  assert.doesNotMatch(text(ui.render()), /recorded award years|lifetime CME credit/);
  ui.change('Training filter', 'CME');
  assert.match(text(ui.render()), /Completion years use browser-local time; credits follow recorded award years/);
  assert.match(text(ui.render()), /Retakes earn no additional lifetime CME credit/);
  ui.change('Training filter', 'Basic');
  assert.doesNotMatch(text(ui.render()), /recorded award years|lifetime CME credit|Credit History/);
  assert.equal(ui.calls.length, 1);
});

test('compact credit history separates amounts from years and keeps all evidence in expandable details', async () => {
  const ui = transcript(); await ready(ui); await cmeYear(ui);
  const headings = nodes(ui.render()).filter(n => n.type === 'th').map(text);
  assert.equal(headings.length, 9);
  assert.deepEqual(headings.slice(-2), ['Credits Earned in 2026', 'Credit History']);
  const cells = nodes(ui.rows()[0]).filter(n => n.type === 'td');
  assert.equal(text(cells[7]), '5');
  assert.match(collapsedText(cells[8]), /Award recordedRecorded years: 2026/);
  assert.doesNotMatch(collapsedText(cells[8]), /5 credits|Original credited/);
  assert.equal(detailValue(cells[8], 'Recorded amount'), '5 credits');
  assert.equal(detailValue(cells[8], 'Original credited score'), '85%');
  assert.ok(detailValue(cells[8], 'Original credited completion'));
  assert.ok(detailValue(cells[8], 'Ledger recorded at'));
  assert.match(text(cells[8]), /2026 · Record 1/);
  assert.ok(nodes(cells[8]).some(n => n.type === 'summary' && !n.props.tabIndex));
});
