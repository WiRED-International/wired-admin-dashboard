import { TranscriptCmeEvidence } from "../../interfaces/UserDataInterface";

const warningLabels: Record<string, string> = {
  module_metadata_unavailable: "Current module information is unavailable.",
  module_archived: "This module is archived; its credit evidence is retained.",
  current_metadata_not_cme: "Current module information differs from the recorded CME evidence.",
  multiple_lifetime_records: "Multiple lifetime credit records require review.",
  unexpected_ledger_amount: "An unexpected recorded credit amount requires review.",
  immutable_snapshot_unavailable: "Original credited score or completion snapshot is unavailable.",
};

export function selectedYearCreditText(evidence: TranscriptCmeEvidence | undefined, yearMatches: boolean) {
  if (evidence?.applicability === "not_applicable") return "—";
  if (!yearMatches || evidence?.applicability !== "cme" || evidence.selectedYearCredits == null) return "Unavailable";
  return String(evidence.selectedYearCredits);
}

function recordedAmounts(evidence: TranscriptCmeEvidence) {
  if (!evidence.records.length) {
    return evidence.evidenceStatus === "no_award_record" ? "Not recorded" : "Unavailable";
  }
  return evidence.records.map(record => {
    if (record.kind === "zero_credit_marker") return "Historical amount unknown";
    return `${record.creditsAwarded} credits${record.kind === "unexpected" ? " (requires review)" : ""}`;
  }).join("; ");
}

export function lifetimeCreditText(evidence?: TranscriptCmeEvidence) {
  if (!evidence) return "Unavailable";
  if (evidence.applicability === "not_applicable") return "—";
  return recordedAmounts(evidence);
}

function creditStatus(evidence?: TranscriptCmeEvidence) {
  if (!evidence) return "Credit information unavailable";
  if (evidence.applicability === "not_applicable") return "Not applicable";
  const review = evidence.evidenceStatus === "multiple_records"
    || evidence.records.some(record => record.kind === "unexpected")
    || evidence.warnings.includes("unexpected_ledger_amount");
  if (review) return "Credit records require review";
  switch (evidence.evidenceStatus) {
    case "award_recorded": return "Award recorded";
    case "historical_marker": return "Historical credit record";
    case "no_award_record": return "No credit award found";
    default: return "Credit information unavailable";
  }
}

function snapshotDate(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

export default function TranscriptCmeEvidenceView({ evidence }: { evidence?: TranscriptCmeEvidence }) {
  return (
    <div style={styles.history}>
      <div style={styles.status}>{creditStatus(evidence)}</div>
      {!!evidence?.records.length && <div style={styles.note}>Recorded years: {Array.from(new Set(evidence.records.map(record => record.year))).join(", ")}</div>}
      {evidence?.latestResult === "failed" && <div style={styles.note}>Below passing score on retained result.</div>}
      {evidence?.evidenceStatus === "historical_marker" && <div style={styles.note}>Historical amount unknown; a zero marker does not establish the original award amount.</div>}
      {!!evidence && (evidence.records.length > 0 || evidence.warnings.length > 0) && (
        <details style={{ marginTop: "8px" }}>
          <summary style={{ cursor: "pointer", color: "#2563EB", fontSize: "13px" }}>Credit record details</summary>
          <ul style={styles.records}>
            {evidence.records.map(record => (
              <li key={record.ledgerId} style={styles.record}>
                <strong style={styles.recordTitle}>{record.year} · Record {record.ledgerId}</strong>
                <dl style={styles.fields}>
                  <div><dt style={styles.label}>Recorded amount</dt><dd style={styles.value}>{record.kind === "zero_credit_marker"
                    ? "Historical marker; ledger contribution: 0. Individual historical amount unknown."
                    : `${record.creditsAwarded} credits${record.kind === "unexpected" ? " (requires review)" : ""}`}</dd></div>
                  <div><dt style={styles.label}>Original credited score</dt><dd style={styles.value}>{record.creditedScore == null ? "Unavailable" : `${record.creditedScore}%`}</dd></div>
                  <div><dt style={styles.label}>Original credited completion</dt><dd style={styles.value}>{snapshotDate(record.creditedCompletionAt)}</dd></div>
                  <div><dt style={styles.label}>Ledger recorded at</dt><dd style={styles.value}>{snapshotDate(record.recordedAt)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
          {evidence.warnings.map(warning => <p key={warning} style={{ ...styles.note, margin: "8px 0 0" }}>{warningLabels[warning] ?? "Additional credit evidence requires review."}</p>)}
        </details>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  history: { fontSize: "14px", lineHeight: 1.5 },
  status: { fontWeight: 600, color: "#334155" },
  note: { fontSize: "13px", color: "#475569" },
  records: { listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: "8px" },
  record: { padding: "10px 12px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px" },
  recordTitle: { display: "block", fontSize: "13px", color: "#334155", marginBottom: "8px" },
  fields: { display: "grid", gap: "8px", margin: 0, fontSize: "13px" },
  label: { color: "#475569", fontWeight: 500 },
  value: { margin: 0, color: "#334155", overflowWrap: "anywhere" },
};
