import { TranscriptAnnualSummary as AnnualSummary } from "../../interfaces/UserDataInterface";
import Button from "../ui/Button";

export default function TranscriptAnnualSummary({ year, summary, pending, failed, onRetry }: {
  year: number;
  summary?: AnnualSummary | null;
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const available = !pending && !failed && summary?.year === year && summary.status === "available"
    && summary.totalCredits != null && summary.openingCredits != null && summary.awardedCredits != null;
  const total = available ? summary.totalCredits! : null;
  const target = 50;
  return (
    <section aria-label={`${year} annual CME summary`} style={{ margin: "16px 0", padding: "16px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px" }}>
      <h3 style={{ margin: "0 0 12px" }}>{year} annual CME</h3>
      {total === null ? (
        <div>
          <p role="status">{pending ? "Loading annual CME total…" : "Annual CME total unavailable. The annual total could not be retrieved."}</p>
          {!pending && <Button onClick={onRetry}>Retry annual CME total</Button>}
        </div>
      ) : (
        <>
          <p><strong>{total} / {target} credits</strong>{total >= target ? " · Target met" : ""}</p>
          <p>Opening balance: {summary!.openingCredits} · Recorded awards: {summary!.awardedCredits} · Remaining credits: {Math.max(0, target - total)}</p>
          <progress aria-label={`${year} annual CME progress`} max={target} value={Math.min(target, Math.max(0, total))} style={{ width: "100%" }} />
        </>
      )}
      <p style={{ margin: "12px 0 0", color: "#475569", fontSize: "13px", lineHeight: 1.5 }}>Annual totals include historical opening balances and awards outside these rows. Opening balances cannot be assigned to individual modules.</p>
    </section>
  );
}
