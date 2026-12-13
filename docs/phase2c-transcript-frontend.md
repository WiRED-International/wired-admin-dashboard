# Phase 2C Learning Transcript frontend implementation

## Baselines and scope

Both repositories were on `main` with clean working trees before implementation:

- Frontend: `ec8a5f6ea15b32347e4e8ceeaab24dd4f8afb61b`.
- Backend: `981d9e4932ea82dd511b5f6d4d4247e352debb55`.

Read the backend Phase 2B API report and full synthetic example, and the Phase 2A
technical design. Searched every `fetchTranscript` caller: only `UserDetailsPage`
used it. No backend, mobile, database, calculator, award eligibility, historical
balance, or production changes. No production access, commit, push, or deployment.
The historical production 30-versus-35 discrepancy remains unexplained.

## Files changed

- `src/api/transcriptAPI.ts`: detailed envelope helper, optional year and cancellation;
  existing array helper retained.
- `src/interfaces/UserDataInterface.ts`: optional CME evidence, summary, and envelope
  interfaces; nullable display ID matches the backend's missing-metadata contract.
- `src/pages/UserDetailsPage.tsx`: mount the transcript independently with a learner
  key; prevent obsolete profile loads from remounting the wrong learner's transcript;
  clear prior learner cards while loading.
- `src/components/users/LearningTranscript.tsx`: transcript loading, local filters,
  year options, table, and request lifecycle.
- `src/components/users/TranscriptAnnualSummary.tsx`: independent annual total and retry.
- `src/components/users/TranscriptCmeEvidence.tsx`: labels and expandable evidence.
- `tests/learningTranscript.test.cjs`: 24 focused synthetic regressions.
- `tests/fixtures/transcript-cme.json`: unmodified copy of the backend synthetic example.
- `tests/userIdentityEdit.test.cjs`: update the component mock and initial hook state
  after moving transcript state out of the profile page; retain existing assertions.
- `docs/phase2c-transcript-frontend.md`: this report and browser validation instructions.

## API and presentation

`fetchTranscript(userId)` still returns the original array. The new
`fetchTranscriptDetails(userId, cmeYear?, signal?)` returns the additive envelope,
passes the abort signal to `fetch`, and preserves authentication and error propagation.
All Years omits `cmeYear`. Old backend responses remain usable without CME metadata.

Only the CME-specific training view gains credit columns and the Latest Completion
heading. Other views retain seven columns with Recorded Completion. Retained scores,
exam attempt numbers, specializations, filtering, and backend completion order are
preserved. No new sorting policy is introduced. The wrapping toolbar and focusable
horizontal table scroll region accommodate the additional columns.

The annual summary appears only for CME plus a specific year, independently of visible
rows. It uses only backend `annualSummary`: opening balance, recorded awards, actual
total and target 50. Remaining credits floor at zero; the progress bar caps at 50 while
the displayed total remains uncapped. Missing, unavailable, mismatched-year, pending,
and failed summaries never become zero or a sum of rows. Partial summary failure has
its own retry. CME is always offered in the training filter, allowing balance-only
years and empty transcripts to expose a valid summary.

Evidence labels distinguish recorded awards, historical records, absent awards,
failed retained results, anomalous records, and unavailable data. Selected-year zero
is displayed only when supplied by known CME evidence for the current response year.
Historical marker amounts stay unknown; their ledger zero is described separately.
All Years lists lifetime recorded amounts and years without an annual total or inferred
historical individual amounts. Expandable native `details` expose every record,
original credited score and completion snapshots, a separately labeled ledger
timestamp, and human-readable warnings. Positive awards survive failed retained scores.

## Timezones and requests

Both year-option derivation and completion filtering use
`new Date(completedAt).getFullYear()`, preserving browser-local behavior. Backend
available years are merged, deduplicated and sorted descending. Ledger years are not
converted. Explanatory text distinguishes completion dates from award years and
explains that this is not an exhaustive quiz-attempt history.

Requests depend on learner, year and explicit retry, not text or training filters.
Each effect owns an AbortController and generation; cleanup aborts and invalidates
it. Both success and failure check the generation and signal. The render also checks
snapshot ownership and year, hiding another learner's rows and a previous year's
total before effects run. A year change may retain completion rows with a stale-data
notice while current credit amounts remain unavailable. Failed refreshes preserve
rows with an accessible alert and retry; a successful latest request clears the error.
Profile loading is separate, so transcript failure does not remove account information.

## Automated validation

Runtime: installed Node v22.23.4 and npm 10.9.9, accessed outside the sandbox because
its NVM symlink target is inaccessible inside it. No runtime or dependencies installed.

- Focused transcript plus existing identity-edit tests: 31/31 passed.
- Full `npm.cmd test`: 213/213 passed, including 24 new transcript regressions.
- `npx.cmd tsc --noEmit`: passed.
- `npm.cmd run build`: passed; Vite's large-chunk warning remains (about 1.91 MB
  minified main JavaScript, about 365 KB gzip).
- Git whitespace checks: passed.

The first focused run had two test assertion/fixture failures: a greedy regex included
the separately labeled ledger date, and a retry fixture omitted its selected year.
Corrected both and reran successfully. The regression suite uses mocked API calls
and the repository's transpiled component/hook harness convention. It does not replace
a real browser run. No frontend browser validation or backend/database tests were run
in this phase. Backend evidence/summary reads are not an atomic snapshot, as documented
by Phase 2B. Missing historical snapshots and exhaustive quiz attempts remain unavailable.

## Exact local browser validation

Use an already isolated local synthetic backend/account for the profile endpoint.
Start the frontend with `npm.cmd run dev` and open its printed localhost URL. Do not
use a production API configuration. Log in with the local administrator account and
open a synthetic learner's `/userview/<id>` route.

For deterministic transcript cases without database edits, use this DevTools Console
snippet on the local Vite page. It mocks only transcript requests; profile/auth remain
on the isolated local backend. Reloading removes the mock. The fixture is served by
Vite directly from the frontend repository's tests directory.

```js
if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
  throw new Error('Use the local development page.');
}
const originalFetch = window.fetch.bind(window);
const transcriptFixture = await originalFetch('/tests/fixtures/transcript-cme.json').then(r => r.json());
window.transcriptCheck = { delay: 0, fail: false, unavailable: false, total: 40, boundary: null };
window.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (!/\/users\/\d+\/transcript$/.test(url.pathname)) return originalFetch(input, options);
  // Capture controls per request. Ignore abort intentionally to exercise generation protection.
  const controls = { ...window.transcriptCheck };
  const year = url.searchParams.has('cmeYear') ? Number(url.searchParams.get('cmeYear')) : null;
  await new Promise(resolve => setTimeout(resolve, controls.delay));
  if (controls.fail) return new Response('{}', { status: 503 });
  const data = structuredClone(transcriptFixture);
  data.cme.selectedYear = year;
  data.cme.annualSummary = year === null ? null : {
    status: controls.unavailable ? 'unavailable' : 'available', year, targetCredits: 50,
    openingCredits: controls.unavailable ? null : year === 2025 ? 50 : 0,
    awardedCredits: controls.unavailable ? null : year === 2026 ? controls.total : 0,
    totalCredits: controls.unavailable ? null : year === 2025 ? 50 : year === 2026 ? controls.total : 0
  };
  for (const row of data.transcript) {
    row.cme.selectedYearCredits = year === null ? null : year === 2026 ? row.cme.selectedYearCredits : 0;
  }
  if (controls.boundary) {
    data.transcript[0].completedAt = controls.boundary;
    data.transcript = [data.transcript[0]];
  }
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
};
```

1. Navigate to another local learner route and back using client navigation so the
   transcript remounts without a full reload (or switch Completion Year to refresh).
   Verify the ten synthetic module rows. Select CME and 2026: eight rows show 5, two
   show 0, and the summary shows 40/50, opening 0, awards 40, remaining 10.
2. Search for `Synthetic module 1`: only modules 1 and 10 match, but the total stays
   40. Search a nonexistent title: empty table, same summary. Clear search. The Network
   panel must show no requests caused by text or training-filter changes.
3. Select 2025: no completion rows; summary remains visible with 50 opening credits,
   0 recorded awards and total 50. Select All Years: no annual total, recorded lifetime
   amounts and years appear. Expand a historical record: individual amount, original
   score and original completion remain unknown/unavailable; the ledger date is separate.
4. Set `transcriptCheck.total = 65`, select another year and return to 2026. Verify
   65/50, Target met, remaining 0 and a full progress bar. Set total back to 40.
5. Set `transcriptCheck.unavailable = true`, switch years and return to 2026. Verify
   Annual CME total unavailable with completion records retained. Set it to false and
   click Retry annual CME total; verify recovery without a full page reload.
6. Set `transcriptCheck.fail = true`, change the year, and verify the alert, stale
   completion notice and unavailable selected-year information. Set fail to false,
   click Retry transcript and verify recovery. For initial-load failure, leave fail
   true and navigate to another local learner. Verify no previous learner rows appear.
7. Set `transcriptCheck.delay = 3000`, select 2025, then immediately set delay to 0
   and select 2026. Verify the previous total disappears during loading; after the
   delayed response finishes, 2026 still shows 40/50. Repeat with fail true on the
   delayed request and false on the newer one. Also navigate to another learner or
   away from the page while a request is delayed; no old data or errors should leak.
8. In Chrome DevTools, More tools > Sensors, set Location to San Francisco (timezone
   America/Los_Angeles). Set `transcriptCheck.boundary = '2026-01-01T00:30:00Z'` and
   switch years to reload. Verify both 2025 and 2026 are offered; the completion appears
   under 2025, while 2026 can still show its ledger summary. Repeat with a custom
   Nairobi location/timezone Africa/Nairobi and boundary `'2025-12-31T22:30:00Z'`:
   the completion appears under 2026. Ledger amounts and award years do not shift.
9. Restore `window.fetch = originalFetch` (or reload). Against isolated local fixture
   records, verify All Programs and non-CME views show Recorded Completion and seven
   columns, exam attempt numbers and specializations remain present, and response
   order is unchanged. Keyboard-tab to Credit record details and expand with Enter;
   check original positive awards on failed retained results and all anomalous records.
   At a narrow viewport, verify toolbar wrapping and horizontal table scrolling.

Additional automated cases cover old-backend responses, same-year/cross-year retakes,
failed scores with previous awards, unknown versus zero, multiple and unexpected
records, and missing snapshots. To repeat these manually, use local response overrides
with the corresponding synthetic cases in `tests/learningTranscript.test.cjs`; never
edit real historical records. No material API-contract deviations were introduced.
