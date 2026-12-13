import { useEffect, useRef, useState } from "react";
import { fetchTranscriptDetails } from "../../api/transcriptAPI";
import { TranscriptResponse } from "../../interfaces/UserDataInterface";
import Panel from "../ui/Panel";
import Button from "../ui/Button";
import TranscriptAnnualSummary from "./TranscriptAnnualSummary";
import TranscriptCmeEvidenceView, { lifetimeCreditText, selectedYearCreditText } from "./TranscriptCmeEvidence";

export default function LearningTranscript({ userId }: { userId: number }) {
  const [searchText, setSearchText] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [snapshot, setSnapshot] = useState<{ userId: number; year: string; data: TranscriptResponse } | null>(null);
  const [request, setRequest] = useState<{ userId: number; year: string; loading: boolean; error: boolean } | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++generation.current;
    const isLatest = () => generation.current === requestId && !controller.signal.aborted;
    setRequest({ userId, year: selectedYear, loading: true, error: false });
    const load = async () => {
      try {
        const data = await fetchTranscriptDetails(userId, selectedYear ? Number(selectedYear) : undefined, controller.signal);
        if (!isLatest()) return;
        setSnapshot({ userId, year: selectedYear, data });
        setRequest({ userId, year: selectedYear, loading: false, error: false });
      } catch {
        if (isLatest()) setRequest({ userId, year: selectedYear, loading: false, error: true });
      }
    };
    void load();
    return () => { ++generation.current; controller.abort(); };
  }, [userId, selectedYear, refreshVersion]);

  // Ownership is checked during render as well as on request completion, so a
  // learner/year change cannot briefly relabel another snapshot before effects run.
  const data = snapshot?.userId === userId ? snapshot.data : undefined;
  const currentRequest = request?.userId === userId && request.year === selectedYear ? request : null;
  const pending = !currentRequest || currentRequest.loading;
  const failed = currentRequest?.error ?? false;
  const yearMatches = !!data && snapshot?.year === selectedYear && data.cme?.selectedYear === Number(selectedYear);
  const transcript = data?.transcript ?? [];
  const availableYears = Array.from(new Set([
    ...transcript.map(record => new Date(record.completedAt).getFullYear()).filter(Number.isFinite),
    ...(data?.cme?.availableYears ?? []),
    ...(selectedYear ? [Number(selectedYear)] : []),
  ])).sort((a, b) => b - a);
  const availableCategories = Array.from(new Set(["CME", ...transcript.map(record => record.training).filter(Boolean)])).sort();
  const cmeView = selectedCategory === "CME";
  const query = searchText.trim().toLowerCase();
  const filteredTranscript = transcript.filter(record => (
    (!query || record.displayId?.toLowerCase().includes(query) || record.title.toLowerCase().includes(query))
    && (!selectedCategory || record.training === selectedCategory)
    && (!selectedYear || String(new Date(record.completedAt).getFullYear()) === selectedYear)
  ));

  return (
    <Panel>
      <h2 style={{ marginTop: 0, marginBottom: "24px", fontSize: "22px", fontWeight: 600 }}>Learning Transcript</h2>
      <div style={styles.toolbar}>
        <label style={styles.searchField}>Search
          <input aria-label="Search transcript" placeholder="Search by ID or title" value={searchText}
            onChange={e => setSearchText(e.target.value)} style={styles.control} />
        </label>
        <label style={styles.filterField}>Training filter
          <select aria-label="Training filter" value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)} style={styles.control}>
            <option value="">All Programs</option>
            {availableCategories.map(category => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
        <label style={styles.filterField}>Completion Year
          <select aria-label="Completion Year" value={selectedYear} onChange={e => setSelectedYear(e.target.value)} style={styles.control}>
            <option value="">All Years</option>
            {availableYears.map(year => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
      </div>
      <p style={styles.note}>{cmeView
        ? "Completion years use browser-local time; credits follow recorded award years. Retakes earn no additional lifetime CME credit. Not a complete attempt history."
        : "Not a complete attempt history. Non-CME modules may show the retained highest-scoring result."}</p>
      {pending && <p role="status">Loading transcript…{data ? " Displayed completion records may be outdated." : ""}</p>}
      {failed && <div role="alert" style={styles.error}>
        <p>{data ? "Unable to refresh transcript. Displayed completion records may be outdated; selected-year credit information is unavailable." : "Unable to load transcript. Please try again."}</p>
        <Button onClick={() => setRefreshVersion(version => version + 1)}>Retry transcript</Button>
      </div>}
      {cmeView && (selectedYear ? (
        <TranscriptAnnualSummary year={Number(selectedYear)} summary={yearMatches ? data?.cme?.annualSummary : null} pending={pending} failed={failed}
          onRetry={() => setRefreshVersion(version => version + 1)} />
      ) : <p style={styles.note}>Select a year to view the annual CME total.</p>)}
      <div role="region" aria-label="Learning transcript records" tabIndex={0} style={{ overflowX: "auto" }}>
        <table style={styles.table} aria-busy={pending}>
          <thead><tr>
            {["ID", "Title", "Type", "Program", "Specialization Association", cmeView ? "Latest Completion" : "Recorded Completion", "Score"].map(label => (
              <th key={label} scope="col" style={styles.header}>{label}</th>
            ))}
            {cmeView && <>
              <th scope="col" style={{ ...styles.header, width: "130px" }}>{selectedYear ? `Credits Earned in ${selectedYear}` : "Recorded Credits"}</th>
              <th scope="col" style={styles.header}>Credit History</th>
            </>}
          </tr></thead>
          <tbody>
            {filteredTranscript.length === 0 ? <tr><td colSpan={cmeView ? 9 : 7} style={styles.empty}>
              {pending ? "Loading training records…" : failed && !data ? "Training records unavailable." : "No training records found."}
            </td></tr> : filteredTranscript.map(record => (
              <tr key={record.recordId}>
                <td style={styles.cell}>{record.type === "Exam" ? "—" : record.displayId ?? "—"}</td>
                <td style={styles.cell}>{record.title}</td>
                <td style={styles.cell}>{record.type === "Exam" && record.attemptNumber ? `${record.type} · Attempt ${record.attemptNumber}` : record.type}</td>
                <td style={styles.cell}>{record.training}</td>
                <td style={styles.cell}>{record.specializations.length ? record.specializations.join(", ") : "—"}</td>
                <td style={styles.cell}>{new Date(record.completedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</td>
                <td style={styles.cell}>{record.score.toFixed(1)}%</td>
                {cmeView && <>
                  <td style={styles.cell}>{selectedYear
                    ? selectedYearCreditText(record.cme, yearMatches && !pending && !failed)
                    : lifetimeCreditText(record.cme)}</td>
                  <td style={{ ...styles.cell, width: "240px" }}><TranscriptCmeEvidenceView evidence={record.cme} /></td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const styles: Record<string, React.CSSProperties> = {
  toolbar: { display: "flex", gap: "12px 16px", marginBottom: "12px", flexWrap: "wrap", alignItems: "flex-end" },
  searchField: { flex: "0 1 300px", minWidth: 0, maxWidth: "100%", fontSize: "13px", fontWeight: 600, color: "#475569" },
  filterField: { flex: "0 1 200px", minWidth: 0, maxWidth: "100%", fontSize: "13px", fontWeight: 600, color: "#475569" },
  control: { display: "block", width: "100%", height: "38px", marginTop: "6px", padding: "0 10px", boxSizing: "border-box", border: "1px solid #CBD5E1", borderRadius: "8px", background: "#FFFFFF", fontFamily: "inherit", fontSize: "14px", color: "#334155" },
  note: { margin: "8px 0 16px", color: "#475569", fontSize: "13px", lineHeight: 1.5 },
  table: { width: "100%", borderCollapse: "collapse" },
  header: { textAlign: "left", padding: "12px", borderBottom: "2px solid #ddd", fontSize: "13px", lineHeight: 1.4, whiteSpace: "normal", overflowWrap: "anywhere" },
  cell: { padding: "12px", borderBottom: "1px solid #eee", verticalAlign: "top", overflowWrap: "anywhere" },
  empty: { textAlign: "center", padding: "40px", color: "#777" },
  error: { background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA", padding: "12px 16px", borderRadius: "8px" },
};
