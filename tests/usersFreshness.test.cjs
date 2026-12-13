const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, imports, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, AbortController, console: { error() {} },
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
// Model React's event batching and dependency-based effect cleanup using the
// repository's dependency-free component harness convention.
function hooks() {
  const slots = [];
  let cursor = 0;
  let pending = [];
  const changed = (a, b) => !a || b.some((v, i) => !Object.is(v, a[i]));
  return {
    react: {
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
      },
      useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
      useCallback(fn, deps) {
        const i = cursor++;
        if (changed(slots[i]?.deps, deps)) slots[i] = { deps, fn };
        return slots[i].fn;
      },
      useEffect(fn, deps) {
        const i = cursor++;
        if (changed(slots[i]?.deps, deps)) pending.push(() => {
          slots[i]?.cleanup?.();
          slots[i] = { deps, effect: fn, cleanup: fn() };
        });
      },
    },
    render(fn) { cursor = 0; const tree = fn(); const effects = pending; pending = []; effects.forEach(fn => fn()); return tree; },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
    replay() { slots.forEach(slot => { if (slot?.effect) { slot.cleanup?.(); slot.cleanup = slot.effect(); } }); },
  };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const result = (credits, pageCount = 3) => ({ users: [{ id: 1, first_name: 'Synthetic', currentYearCmeCredits: credits }], pageCount });
function page() {
  const h = hooks();
  const calls = [];
  const imports = {
    react: h.react,
    '../api/usersAPI': { searchUsersBroad: (...args) => new Promise((resolve, reject) => calls.push({ args, resolve, reject })) },
    '../api/organizationsAPI': { fetchAdminOrganizations: async () => ({ organizations: [{ id: 7, name: 'Synthetic Org' }] }) },
  };
  for (const name of ['ui/PageHeader', 'ui/PageContainer', 'ui/Panel', 'ui/Button', 'UserSearchControls', 'UserTable/UsersTable', 'LoadingSpinner/LoadingSpinner'])
    imports[`../components/${name}`] = { default: name };
  const component = load('src/pages/Users.tsx', imports).default;
  const ui = { calls, render: () => h.render(component), unmount: () => h.unmount(), replay: () => h.replay(),
    props: type => nodes(ui.render()).find(n => n.type === type).props,
    submit(query = '') { const p = ui.props('UserSearchControls'); p.setCurrentPage(1); p.setSearchQuery(query); p.onSearch(); ui.render(); },
    retry() { nodes(ui.render()).find(n => n.type === 'ui/Button' && text(n) === 'Retry').props.onClick(); ui.render(); },
    alert: () => nodes(ui.render()).find(n => n.props?.role === 'alert'),
    loading: () => nodes(ui.render()).some(n => n.type === 'LoadingSpinner/LoadingSpinner'),
    credits: () => ui.props('UserTable/UsersTable').users[0]?.currentYearCmeCredits,
  };
  ui.render();
  return ui;
}

test('initial load and identical searches refresh synthetic CME 30 → 35 → 40 once each', async () => {
  const ui = page();
  assert.equal(ui.calls.length, 1);
  assert.equal(ui.loading(), true);
  for (const credits of [30, 35, 40]) {
    if (credits !== 30) ui.submit();
    assert.equal(ui.calls.length, [30, 35, 40].indexOf(credits) + 1);
    ui.calls.at(-1).resolve(result(credits)); await flush();
    assert.equal(ui.credits(), credits);
    assert.equal(ui.loading(), false);
  }
});

test('search, rows, organization and sorting batch page reset into one request', async () => {
  const ui = page(); ui.calls[0].resolve(result(30)); await flush();
  ui.props('UserSearchControls').setCurrentPage(3); ui.render();
  assert.equal(ui.calls.at(-1).args[1], 3);
  ui.submit('Synthetic');
  assert.equal(ui.calls.length, 3);
  assert.equal(ui.calls[2].args[0], 'Synthetic');
  assert.equal(ui.calls[2].args[1], 1);
  const controls = ui.props('UserSearchControls');
  controls.setRowsPerPage(100); controls.setOrganizationId(7); controls.setCurrentPage(1); ui.render();
  assert.equal(ui.calls.length, 4);
  assert.equal(ui.calls[3].args[2], 100);
  assert.equal(ui.calls[3].args[5], 7);
  const table = ui.props('UserTable/UsersTable');
  table.setSortBy('currentYearCmeCredits'); table.setSortOrder('DESC'); table.setCurrentPage(1); ui.render();
  assert.equal(ui.calls.length, 5);
  assert.equal(ui.calls[4].args[3], 'currentYearCmeCredits');
  assert.equal(ui.calls[4].args[4], 'DESC');
  assert.equal(ui.calls[4].args[5], 7);
});

test('late 30-credit success cannot overwrite newer 35-credit users or pagination', async () => {
  const ui = page(); ui.submit();
  assert.equal(ui.calls[0].args[6].aborted, true);
  ui.calls[1].resolve(result(35, 5)); await flush();
  ui.calls[0].resolve(result(30, 2)); await flush();
  assert.equal(ui.credits(), 35);
  assert.equal(ui.props('UserSearchControls').totalPages, 5);
});

test('old success and failure cannot clear latest loading or replace latest error', async () => {
  const ui = page(); ui.submit(); ui.submit();
  ui.calls[0].resolve(result(30)); await flush();
  assert.equal(ui.loading(), true);
  assert.equal(ui.credits(), undefined);
  ui.calls[2].reject(new Error('latest failure')); await flush();
  const message = text(ui.alert());
  assert.match(message, /Unable to load users/);
  ui.calls[1].reject(new Error('old failure')); await flush();
  assert.equal(text(ui.alert()), message);
  ui.retry(); ui.calls[3].resolve(result(35)); await flush();
  assert.equal(ui.alert(), undefined);
});

test('old failure does not clear loading or add an error to a newer success', async () => {
  const ui = page(); ui.submit();
  ui.calls[0].reject(new Error('old failure')); await flush();
  assert.equal(ui.loading(), true);
  assert.equal(ui.alert(), undefined);
  ui.calls[1].resolve(result(35)); await flush();
  assert.equal(ui.alert(), undefined);
});

test('failed refresh retains results and metadata, warns of stale data, and retry clears warning', async () => {
  const ui = page(); ui.calls[0].resolve(result(30)); await flush();
  ui.submit(); ui.calls[1].reject(new Error('offline')); await flush();
  assert.equal(ui.credits(), 30);
  assert.equal(ui.props('UserSearchControls').totalPages, 3);
  assert.match(text(ui.alert()), /Displayed results may be outdated/);
  ui.retry();
  assert.ok(ui.alert());
  assert.equal(ui.loading(), true);
  ui.calls[2].resolve(result(40)); await flush();
  assert.equal(ui.alert(), undefined);
  assert.equal(ui.credits(), 40);
});

test('cleanup aborts on unmount and ignores late settlements, including StrictMode effect replay', async () => {
  const replay = page(); replay.replay();
  assert.equal(replay.calls.length, 2);
  assert.equal(replay.calls[0].args[6].aborted, true);
  replay.calls[1].resolve(result(35)); await flush();
  replay.calls[0].resolve(result(30)); await flush();
  assert.equal(replay.credits(), 35);
  for (const fail of [false, true]) {
    const ui = page(); ui.unmount();
    assert.equal(ui.calls[0].args[6].aborted, true);
    if (fail) ui.calls[0].reject(new Error('late failure'));
    else ui.calls[0].resolve(result(30));
    await flush();
    assert.equal(ui.credits(), undefined);
    assert.equal(ui.alert(), undefined);
  }
});

test('real table preserves name mapping, sort toggling and page reset', () => {
  const calls = [];
  const imports = {};
  for (const id of ['../ui/TableContainer', './UserTableActions', '../SortButton/SortButtons', '../ui/table/Table']) imports[id] = { default: id };
  imports['./UsersTable.module.css'] = { default: {} };
  imports['../../globalStyles'] = { globalStyles: { colors: {} } };
  imports['../../utils/helperFunctions'] = { getCellStyle: () => ({}) };
  const component = load('src/components/UserTable/UsersTable.tsx', imports).default;
  const props = { users: [], sortBy: 'first_name', sortOrder: 'ASC',
    setSortBy: v => calls.push(['sort', v]), setSortOrder: v => calls.push(['order', v]),
    setCurrentPage: v => calls.push(['page', v]) };
  const heads = nodes(component(props)).filter(n => n.type === 'th');
  heads[0].props.onClick();
  assert.deepEqual(calls.splice(0), [['order', 'DESC'], ['page', 1]]);
  heads[1].props.onClick();
  assert.deepEqual(calls.splice(0), [['sort', 'email'], ['order', 'ASC'], ['page', 1]]);
  heads.at(-1).props.onClick(); assert.equal(calls.length, 0);
});

test('real search controls keep typing local, trim on submit, and request an explicit refresh', () => {
  const h = hooks(); const calls = [];
  const imports = { react: h.react };
  for (const id of ['../components/ui/Button', '../components/ui/Input', '../components/ui/Select', '../components/ui/Toolbar', './Common/SearchableOrganizationPicker'])
    imports[id] = { default: id };
  const component = load('src/components/UserSearchControls.tsx', imports).default;
  const props = { currentPage: 3, rowsPerPage: 50, totalPages: 4, searchQuery: '', organizations: [], organizationId: null,
    setCurrentPage: v => calls.push(['page', v]), setRowsPerPage: v => calls.push(['rows', v]), setOrganizationId: v => calls.push(['organization', v]),
    setSearchQuery: v => calls.push(['query', v]), onSearch: () => calls.push(['refresh']) };
  const render = () => h.render(() => component(props));
  nodes(render()).find(n => n.type === '../components/ui/Input').props.onChange({ target: { value: '  Synthetic  ' } });
  assert.equal(calls.length, 0);
  for (let i = 0; i < 2; i++) nodes(render()).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(calls, [['page', 1], ['query', 'Synthetic'], ['refresh'], ['page', 1], ['query', 'Synthetic'], ['refresh']]);
  calls.length = 0;
  nodes(render()).find(n => n.type === './Common/SearchableOrganizationPicker').props.onSelect(7);
  assert.deepEqual(calls.splice(0), [['organization', 7], ['page', 1]]);
  nodes(render()).filter(n => n.type === '../components/ui/Select')[1].props.onChange({ target: { value: '100' } });
  assert.deepEqual(calls.splice(0), [['page', 1], ['rows', 100]]);
  nodes(render()).filter(n => n.type === '../components/ui/Select')[0].props.onChange({ target: { value: '2' } });
  assert.deepEqual(calls.splice(0), [['page', 2], ['rows', 50]]);
});

test('broad API forwards cancellation signal and preserves filters without making real network calls', async () => {
  const controller = new AbortController(); const calls = []; const logs = [];
  const api = load('src/api/usersAPI.ts', {
    '../utils/auth': { default: { getToken: () => 'synthetic-token' } },
    '../utils/globalVariables': { apiPrefix: '/synthetic' },
  }, { console: { error: (...args) => logs.push(args) }, fetch: async (...args) => {
    calls.push(args);
    if (controller.signal.aborted) throw new Error('cancelled');
    return { ok: true, json: async () => result(35) };
  } });
  assert.equal((await api.searchUsersBroad('A B', 2, 100, 'email', 'DESC', 7, controller.signal)).users[0].currentYearCmeCredits, 35);
  assert.equal(calls[0][1].signal, controller.signal);
  assert.match(calls[0][0], /query=A%20B&pageNumber=2&rowsPerPage=100&sortBy=email&sortOrder=DESC&organizationId=7/);
  controller.abort();
  await assert.rejects(api.searchUsersBroad('', 1, 50, null, 'ASC', null, controller.signal));
  assert.equal(logs.length, 0);
});
