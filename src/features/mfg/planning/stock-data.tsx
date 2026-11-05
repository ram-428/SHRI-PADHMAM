"use client";

import { DownloadIcon, PlugZapIcon, RefreshCwIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { DataGrid, Drawer, Field, FilterBar, FilterField, Grid, MiniTable, Notice, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatCard, StatusPill, Tabs, type Column } from "@/components/mfg/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";

import { boxQty, dmy, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { StockRow, StockSnapshot } from "../types";

const TABS = ["Stock Snapshots", "Import Stock", "ERP Retrieval", "Integration Settings"] as const;
type Tab = (typeof TABS)[number];
const STEPS = ["Select File", "Map Columns", "Validate", "Preview", "Confirm Snapshot"] as const;
const FIELDS = [["code", "Material Code"], ["available", "Available Quantity"], ["pending", "Pending Mill Quantity"], ["uom", "Quantity UOM"], ["width", "Paper Width (cm)"]] as const;
type FieldKey = (typeof FIELDS)[number][0];

const SAMPLE_HEADER = ["Material Code", "Material Name", "GSM", "BF", "Shade", "Width", "Available Qty", "Pending Mill Qty", "UOM"];
const SAMPLE_ROWS = [
  ["RM-001", "Kraft Liner", "180", "24", "Natural", "185", "500", "300", "kg"],
  ["RM-002", "Kraft Fluting", "150", "20", "Natural", "185", "0.8", "500", "tonne"],
  ["RM-003", "Kraft Liner", "180", "22", "Natural", "185", "700", "100", "kg"],
  ["RM-004", "Kraft Liner", "200", "28", "Natural", "185", "1300", "0", "kg"],
  ["ERP-PAPER-180-24-182", "Kraft Liner", "180", "24", "Natural", "182", "250", "0", "kg"],
  ["RM-999", "Unknown paper", "100", "12", "Natural", "185", "90", "0", "kg"],
  ["RM-003", "Kraft Liner", "180", "22", "Natural", "185", "700", "100", "kg"],
  ["RM-005", "Test Liner", "120", "16", "Natural", "182", "-40", "0", "kg"],
  ["RM-006", "Kraft Fluting", "120", "18", "Natural", "185", "600", "0", "bales"],
];

interface Checked {
  row: number;
  code: string;
  name: string;
  matchedId: string | null;
  available: number | null;
  pending: number | null;
  uom: string;
  result: "Valid" | "Warning" | "Error";
  notes: string[];
}

export function StockData({ planId, initialTab }: { planId?: string; initialTab?: string }) {
  const store = useAppStore();
  const { snapshots, imports, materials, plans } = store;
  const router = useRouter();
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t === initialTab) ?? "Stock Snapshots") as Tab);
  const [view, setView] = useState<StockSnapshot | null>(null);

  // import flow
  const [step, setStep] = useState(0);
  const [source, setSource] = useState<"Excel" | "CSV" | "ERP">("CSV");
  const [uploadType, setUploadType] = useState("Combined Stock");
  const [asOf, setAsOf] = useState(todayIso());
  const [fileName, setFileName] = useState("");
  const [header, setHeader] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<FieldKey, number>>({ code: -1, available: -1, pending: -1, uom: -1, width: -1 });
  const [manual, setManual] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  // erp
  const [erp, setErp] = useState({ name: "Existing ERP", connection: "Main ERP", method: "REST API", url: "https://erp.example.local/api", auth: "API Key", credential: "", availableEndpoint: "/stock/available", pendingEndpoint: "/stock/pending-mill", enabled: true, status: "Connected" as "Connected" | "Connection Failed" | "Not Configured" | "Disabled", lastCheck: "2026-11-01T09:20:00" });
  const [retrieving, setRetrieving] = useState(false);

  const plan = plans.find((p) => p.id === planId);
  const { values, set, reset, resetKey } = useFilters({ q: "", source: "", status: "", from: "", to: "" });

  const findMaterial = (code: string) => {
    const c = code.trim().toLowerCase();
    const manualId = manual[code];
    if (manualId) return materials.find((m) => m.id === manualId) ?? null;
    return materials.find((m) => m.code.toLowerCase() === c || m.erpCode.toLowerCase() === c) ?? null;
  };

  const checked: Checked[] = rows.map((r, i) => {
    const get = (k: FieldKey) => (mapping[k] >= 0 ? (r[mapping[k]] ?? "").trim() : "");
    const code = get("code");
    const uomRaw = (get("uom") || "kg").toLowerCase();
    const factor = uomRaw === "kg" ? 1 : uomRaw === "tonne" || uomRaw === "tonnes" ? 1000 : null;
    const toNum = (v: string) => (v === "" ? null : Number(v));
    const avRaw = toNum(get("available"));
    const pdRaw = toNum(get("pending"));
    const notes: string[] = [];
    let result: Checked["result"] = "Valid";
    const flag = (level: "Warning" | "Error", note: string) => {
      notes.push(note);
      if (level === "Error" || result === "Valid") result = level;
    };
    const material = code ? findMaterial(code) : null;
    if (!code) flag("Error", "Missing material code");
    else if (!material) flag("Error", "Unmatched material code");
    if (factor === null) flag("Error", `Unit mismatch: “${get("uom")}” is not a recognised unit`);
    for (const [label, v] of [["Available", avRaw], ["Pending", pdRaw]] as const) {
      if (v !== null && (Number.isNaN(v) || v < 0)) flag("Error", `${label} quantity invalid (negative or non-numeric)`);
    }
    if (material && get("width") && Number(get("width")) !== material.width) flag("Warning", `Specification mismatch: width ${get("width")} cm vs ${material.width} cm in master`);
    if (code && rows.findIndex((x, j) => j < i && (x[mapping.code] ?? "").trim().toLowerCase() === code.toLowerCase()) >= 0) flag("Warning", "Duplicate record — review; not summed automatically");
    const mult = factor ?? 1;
    const ok = (v: number | null) => (v === null || Number.isNaN(v) || v < 0 ? null : v * mult);
    return { row: i + 2, code, name: material?.name ?? r[1] ?? "", matchedId: material?.id ?? null, available: ok(avRaw), pending: ok(pdRaw), uom: uomRaw, result, notes };
  });

  const metrics = {
    total: checked.length,
    valid: checked.filter((c) => c.result === "Valid").length,
    unmatched: checked.filter((c) => c.notes.some((n) => n.startsWith("Unmatched") || n.startsWith("Missing"))).length,
    invalid: checked.filter((c) => c.notes.some((n) => n.includes("invalid"))).length,
    duplicates: checked.filter((c) => c.notes.some((n) => n.startsWith("Duplicate"))).length,
    units: checked.filter((c) => c.notes.some((n) => n.startsWith("Unit"))).length,
    spec: checked.filter((c) => c.notes.some((n) => n.startsWith("Specification"))).length,
  };
  const errors = checked.filter((c) => c.result === "Error").length;
  const warnings = checked.filter((c) => c.result === "Warning").length;
  const overall = errors > 0 ? "Failed" : warnings > 0 ? "Warnings" : "Validated";

  const resetImport = () => {
    setStep(0); setFileName(""); setHeader([]); setRows([]); setManual({}); setMapping({ code: -1, available: -1, pending: -1, uom: -1, width: -1 });
  };

  const autoMap = (h: string[]) => {
    const find = (...needles: string[]) => h.findIndex((x) => needles.some((n) => x.toLowerCase().includes(n)));
    setMapping({ code: find("material code", "code"), available: find("available"), pending: find("pending"), uom: find("uom", "unit"), width: find("width", "deckle") });
  };

  const loadSample = (src: "Excel" | "CSV" | "ERP" = source) => {
    setSource(src);
    setFileName(src === "ERP" ? "ERP retrieval" : "sample_stock_data.csv");
    setHeader(SAMPLE_HEADER);
    setRows(SAMPLE_ROWS);
    autoMap(SAMPLE_HEADER);
    setStep(1);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "csv" && ext !== "xlsx") {
      toast.error("Unsupported file format. Upload an .xlsx or .csv file.");
      return;
    }
    setSource(ext === "csv" ? "CSV" : "Excel");
    setFileName(file.name);
    if (ext === "xlsx") {
      toast.message("Excel parsing is not wired in this front-end demo — loading sample rows for the preview.");
      loadSample("Excel");
      setFileName(file.name);
      return;
    }
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean).map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "")));
    if (lines.length < 2) {
      toast.error("The file has no data rows.");
      return;
    }
    setHeader(lines[0]!);
    setRows(lines.slice(1));
    autoMap(lines[0]!);
    setStep(1);
  };

  const downloadTemplate = () => {
    const csv = [SAMPLE_HEADER.join(","), ...SAMPLE_ROWS.slice(0, 4).map((r) => r.join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "stock_import_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const confirm = () => {
    if (errors > 0) {
      toast.error("Resolve unmatched materials and invalid rows before creating a snapshot.");
      return;
    }
    const seen = new Set<string>();
    const out: StockRow[] = [];
    for (const c of checked) {
      if (!c.matchedId || seen.has(c.matchedId)) continue; // first occurrence wins; duplicates never double-count
      seen.add(c.matchedId);
      out.push({ materialId: c.matchedId, available: c.available, pending: uploadType === "Available Stock" ? null : c.pending });
    }
    const ref = nextNumber("SNP", snapshots.map((s) => s.ref));
    const snapshot: StockSnapshot = { id: newId("snp"), ref, asOf, source, sourceRef: fileName, importedOn: new Date().toISOString(), importedBy: "Ramesh Kumar", status: overall === "Warnings" ? "Warnings" : "Validated", rows: out };
    store.save("snapshots", snapshot);
    store.save("imports", { id: newId("imp"), ref: nextNumber("IMP", imports.map((i) => i.ref)), source, fileName, date: todayIso(), by: "Ramesh Kumar", records: out.length, status: overall === "Warnings" ? "Imported with Warnings" : "Validated" });
    toast.success(`${ref} created from ${out.length} materials.`);
    resetImport();
    setTab("Stock Snapshots");
  };

  const retrieve = () => {
    if (!erp.enabled || erp.status !== "Connected") {
      toast.error("ERP connection unavailable. Check Integration Settings and test the connection.");
      return;
    }
    setRetrieving(true);
    window.setTimeout(() => {
      setRetrieving(false);
      loadSample("ERP");
      setTab("Import Stock");
      toast.success("ERP data retrieved. Review the validation results before creating a snapshot.");
    }, 700);
  };

  const columns: Column<StockSnapshot>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "ref", header: "Snapshot Reference", sort: (s) => s.ref, render: (s) => <button className="text-primary font-semibold hover:underline" onClick={() => setView(s)}>{s.ref}</button> },
    { key: "asof", header: "Stock As-of Date", sort: (s) => s.asOf, render: (s) => dmy(s.asOf) },
    { key: "src", header: "Data Source", render: (s) => s.source },
    { key: "sref", header: "Source File / ERP Ref", render: (s) => s.sourceRef },
    { key: "mc", header: "Materials", align: "right", render: (s) => s.rows.length },
    { key: "av", header: "Total Available (kg)", align: "right", render: (s) => (s.rows.every((r) => r.available !== null) ? boxQty(s.rows.reduce((a, r) => a + (r.available ?? 0), 0)) : "—") },
    { key: "pd", header: "Total Pending Mill (kg)", align: "right", render: (s) => (s.rows.every((r) => r.pending !== null) ? boxQty(s.rows.reduce((a, r) => a + (r.pending ?? 0), 0)) : "—") },
    { key: "um", header: "Missing Data", align: "right", render: (s) => s.rows.filter((r) => r.available === null || r.pending === null).length },
    { key: "vs", header: "Validation", render: (s) => <StatusPill status={s.status} /> },
    { key: "on", header: "Imported / Retrieved On", render: (s) => dmy(s.importedOn) },
    { key: "by", header: "Imported By", render: (s) => s.importedBy },
    { key: "act", header: "Actions", render: (s) => (
      <div className="flex gap-1">
        <Button size="sm" variant="outline" onClick={() => setView(s)}>View</Button>
        {planId && s.status !== "Failed" ? <Button size="sm" onClick={() => { if (plan) store.save("plans", { ...plan, snapshotId: s.id, calculated: false }); toast.success(`${s.ref} applied to ${plan?.no}. Recalculate shortages in the plan.`); router.push(`${ROUTES.PURCHASE_PLANNING}/${planId}?mode=edit&tab=Stock+Availability`); }}>Use in Planning</Button> : null}
      </div>
    ) },
  ];

  const filtered = snapshots
    .filter((s) => (!values.q || [s.ref, s.sourceRef].some((t) => t.toLowerCase().includes(values.q.toLowerCase()))) && (!values.source || s.source === values.source) && (!values.status || s.status === values.status) && (!values.from || s.asOf >= values.from) && (!values.to || s.asOf <= values.to))
    .sort((a, b) => b.importedOn.localeCompare(a.importedOn));

  return (
    <>
      <PageTitle
        back={planId ? { href: `${ROUTES.PURCHASE_PLANNING}/${planId}?mode=edit&tab=Stock+Availability`, label: `Return to ${plan?.no ?? "planning"}` } : { href: ROUTES.PURCHASE_PLANNING, label: "Back to Planning List" }}
        title="Stock Data Management"
        description="Import or retrieve stock, validate it, and keep immutable snapshots for purchase planning. This is not an inventory ledger."
        actions={<><Button onClick={() => setTab("Import Stock")}><UploadIcon /> Import Stock Data</Button><Button variant="outline" onClick={() => setTab("ERP Retrieval")} disabled={!erp.enabled}><RefreshCwIcon /> Refresh from ERP</Button></>}
      />
      {planId && plan ? <Notice>Opened from purchase plan <strong>{plan.no}</strong>. After importing, choose “Use in Planning” to return without re-entering the product or quantity.</Notice> : null}
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "Stock Snapshots" ? (
        <>
          <FilterBar onReset={reset}>
            <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search snapshot reference or file name" />
            <FilterField label="Data Source" className="min-w-32"><SelectBox value={values.source} onChange={(e) => set({ source: e.target.value })}><option value="">All</option><option>Excel</option><option>CSV</option><option>ERP</option></SelectBox></FilterField>
            <FilterField label="Import Status"><SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option><option>Validated</option><option>Warnings</option><option>Failed</option></SelectBox></FilterField>
            <FilterField label="Snapshot From" className="min-w-36"><Input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} /></FilterField>
            <FilterField label="Snapshot To" className="min-w-36"><Input type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} /></FilterField>
          </FilterBar>
          <DataGrid rows={filtered} columns={columns} rowKey={(s) => s.id} resetKey={resetKey} />
          <Section title="G · Import / Retrieval History" subtitle="Newest first — history is never replaced" defaultOpen>
            <MiniTable head={[{ label: "Reference" }, { label: "Source" }, { label: "File Name" }, { label: "Date" }, { label: "Imported By" }, { label: "Records", align: "right" }, { label: "Status" }]}>
              {[...imports].sort((a, b) => b.date.localeCompare(a.date)).map((i) => <tr key={i.id}><td>{i.ref}</td><td>{i.source}</td><td>{i.fileName}</td><td>{dmy(i.date)}</td><td>{i.by}</td><td className="text-right">{i.records}</td><td><Badge variant={i.status.includes("Failed") ? "destructive" : i.status.includes("Warn") ? "warning" : "success"}>{i.status}</Badge></td></tr>)}
            </MiniTable>
          </Section>
        </>
      ) : null}

      {tab === "Import Stock" ? (
        <Section title="Excel / CSV Stock Data Import" subtitle="Select File → Map Columns → Validate → Preview → Confirm Snapshot" collapsible={false}>
          <ol className="flex flex-wrap gap-2" aria-label="Import steps">
            {STEPS.map((s, i) => <li key={s} className={cn("rounded-full border px-3 py-1 text-xs font-medium", i === step ? "border-primary bg-primary/10 text-primary" : i < step ? "bg-muted text-foreground" : "text-muted-foreground")}>{i + 1}. {s}</li>)}
          </ol>

          {step === 0 ? (
            <div className="space-y-4">
              <Grid cols={4}>
                <Field label="Data Source"><SelectBox value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="CSV">Excel/CSV Upload (.csv)</option><option value="Excel">Excel/CSV Upload (.xlsx)</option></SelectBox></Field>
                <Field label="Upload Type" required><SelectBox value={uploadType} onChange={(e) => setUploadType(e.target.value)}><option>Combined Stock</option><option>Available Stock</option><option>Pending Mill Stock</option></SelectBox></Field>
                <Field label="Stock As-of Date" required><Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field>
                <ReadValue label="Purchase Plan Reference" value={plan?.no ?? "—"} />
              </Grid>
              <div
                className="border-border hover:border-primary flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void onFile(e.dataTransfer.files[0]); }}
              >
                <UploadIcon className="text-muted-foreground size-6" />
                <p className="text-sm font-medium">Drag and drop an Excel (.xlsx) or CSV file here</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Browse File</Button>
                  <Button variant="outline" size="sm" onClick={downloadTemplate}><DownloadIcon /> Download Sample Template</Button>
                  <Button variant="secondary" size="sm" onClick={() => loadSample()}>Use sample data</Button>
                </div>
                <input ref={fileRef} type="file" accept=".csv,.xlsx" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
                <p className="text-muted-foreground text-xs">No stock file selected. Available and pending mill stock stay separate; missing balances are never treated as zero.</p>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <p className="text-sm">File: <strong>{fileName}</strong> · {rows.length} data rows</p>
              <Grid cols={3}>
                {FIELDS.map(([key, label]) => (
                  <Field key={key} label={label} required={key === "code"} error={key === "code" && mapping.code < 0 ? "Material Code column is required." : null}>
                    <SelectBox value={mapping[key]} onChange={(e) => setMapping((m) => ({ ...m, [key]: Number(e.target.value) }))}>
                      <option value={-1}>— not mapped —</option>
                      {header.map((h, i) => <option key={i} value={i}>{h}</option>)}
                    </SelectBox>
                  </Field>
                ))}
              </Grid>
              <div className="flex gap-2"><Button variant="outline" onClick={resetImport}>Choose another file</Button><Button disabled={mapping.code < 0} onClick={() => setStep(2)}>Validate File</Button></div>
            </div>
          ) : null}

          {step >= 2 ? (
            <div className="space-y-4">
              <Grid cols={4}>
                <StatCard label="Total Source Records" value={metrics.total} />
                <StatCard label="Valid Records" value={metrics.valid} tone="success" />
                <StatCard label="Unmatched Materials" value={metrics.unmatched} tone={metrics.unmatched ? "destructive" : "neutral"} />
                <StatCard label="Invalid Quantities" value={metrics.invalid} tone={metrics.invalid ? "destructive" : "neutral"} />
                <StatCard label="Duplicate Records" value={metrics.duplicates} tone={metrics.duplicates ? "warning" : "neutral"} />
                <StatCard label="Unit Mismatches" value={metrics.units} tone={metrics.units ? "destructive" : "neutral"} />
                <StatCard label="Specification Mismatches" value={metrics.spec} tone={metrics.spec ? "warning" : "neutral"} />
                <StatCard label="Overall Validation" value={overall} tone={overall === "Validated" ? "success" : overall === "Warnings" ? "warning" : "destructive"} />
              </Grid>
              <MiniTable head={[{ label: "Row" }, { label: "Source Code" }, { label: "Matched Internal Material" }, { label: "Available (kg)", align: "right" }, { label: "Pending (kg)", align: "right" }, { label: "Result" }, { label: "Details" }]}>
                {checked.map((c) => (
                  <tr key={c.row} className={cn(c.result === "Error" && "bg-destructive/5", c.result === "Warning" && "bg-warning/10")}>
                    <td>{c.row}</td><td>{c.code || "—"}</td>
                    <td className="min-w-52">
                      {c.matchedId ? <span>{materials.find((m) => m.id === c.matchedId)?.code}</span> : (
                        <SelectBox className="h-9" value={manual[c.code] ?? ""} onChange={(e) => setManual((m) => ({ ...m, [c.code]: e.target.value }))}>
                          <option value="">Map to material…</option>
                          {materials.filter((m) => m.category === "Paper").map((m) => <option key={m.id} value={m.id}>{m.code} · {m.gsm}/{m.bf} · {m.width} cm</option>)}
                        </SelectBox>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{c.available === null ? "—" : boxQty(c.available)}</td><td className="text-right tabular-nums">{c.pending === null ? "—" : boxQty(c.pending)}</td>
                    <td><StatusPill status={c.result === "Valid" ? "Validated" : c.result === "Warning" ? "Warnings" : "Failed"} /></td>
                    <td className="text-xs">{c.notes.join("; ") || "OK"}</td>
                  </tr>
                ))}
              </MiniTable>
              <p className="text-muted-foreground text-xs">Material Code is the matching key. GSM/BF alone never merges materials; width and shade differences are flagged, not auto-accepted. Duplicate rows are flagged and the first occurrence is used — never summed silently.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={resetImport}>Cancel</Button>
                <Button variant="outline" onClick={() => setStep(1)}>Back to mapping</Button>
                <Button disabled={errors > 0} onClick={confirm}>Confirm Snapshot</Button>
                {errors > 0 ? <span className="text-destructive self-center text-xs">Resolve {errors} error row(s) first — map unmatched codes above.</span> : null}
              </div>
            </div>
          ) : null}
        </Section>
      ) : null}

      {tab === "ERP Retrieval" ? (
        <Section title="C · ERP Data Retrieval" subtitle="ERP is the source of balances; this app never writes to ERP inventory" collapsible={false}>
          <Grid cols={4}>
            <ReadValue label="ERP Connection" value={erp.connection} />
            <ReadValue label="Connection Status" value={erp.enabled ? erp.status : "Disabled"} />
            <ReadValue label="Stock Data Types" value="Available + Pending Mill" />
            <ReadValue label="Last Successful Retrieval" value={dmy(erp.lastCheck)} />
          </Grid>
          {!erp.enabled || erp.status !== "Connected" ? <Notice tone="destructive">ERP connection is {erp.enabled ? erp.status.toLowerCase() : "disabled"}. Retrieval is unavailable until the connection is tested successfully.</Notice> : null}
          <Button onClick={retrieve} disabled={retrieving}><RefreshCwIcon className={retrieving ? "animate-spin" : ""} /> {retrieving ? "Retrieving…" : "Retrieve Stock"}</Button>
          <p className="text-muted-foreground text-xs">Failed or partial responses are reported clearly. If the ERP does not supply pending mill stock, that dataset stays unavailable — never assumed zero.</p>
        </Section>
      ) : null}

      {tab === "Integration Settings" ? (
        <Section title="H · ERP Integration Settings" subtitle="Restricted to authorised configuration users" collapsible={false}>
          <Grid cols={3}>
            <Field label="ERP Name" required><Input value={erp.name} onChange={(e) => setErp({ ...erp, name: e.target.value })} /></Field>
            <Field label="Connection Name" required><Input value={erp.connection} onChange={(e) => setErp({ ...erp, connection: e.target.value })} /></Field>
            <Field label="Integration Method"><SelectBox value={erp.method} onChange={(e) => setErp({ ...erp, method: e.target.value })}><option>REST API</option><option>SOAP API</option><option>Approved File Interface</option></SelectBox></Field>
            <Field label="Base URL / Endpoint"><Input value={erp.url} onChange={(e) => setErp({ ...erp, url: e.target.value })} /></Field>
            <Field label="Authentication Type"><SelectBox value={erp.auth} onChange={(e) => setErp({ ...erp, auth: e.target.value })}><option>API Key</option><option>Basic Authentication over HTTPS</option><option>OAuth 2.0</option><option>Other ERP-supported</option></SelectBox></Field>
            <Field label="Credential Reference" hint="Stored securely; masked everywhere else"><Input type="password" value={erp.credential} placeholder="••••••••" onChange={(e) => setErp({ ...erp, credential: e.target.value })} /></Field>
            <Field label="Available Stock Endpoint"><Input value={erp.availableEndpoint} onChange={(e) => setErp({ ...erp, availableEndpoint: e.target.value })} /></Field>
            <Field label="Pending Mill Stock Endpoint"><Input value={erp.pendingEndpoint} onChange={(e) => setErp({ ...erp, pendingEndpoint: e.target.value })} /></Field>
            <Field label="Integration Status">
              <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={erp.enabled} onChange={(e) => setErp({ ...erp, enabled: e.target.checked })} /> {erp.enabled ? "Enabled" : "Disabled"}</label>
            </Field>
          </Grid>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => { setErp({ ...erp, status: erp.url.startsWith("http") ? "Connected" : "Connection Failed", lastCheck: new Date().toISOString() }); toast[erp.url.startsWith("http") ? "success" : "error"](erp.url.startsWith("http") ? "Connection test succeeded." : "Connection test failed — check the URL."); }}><PlugZapIcon /> Test Connection</Button>
            <Button variant="outline" onClick={() => toast.success("Material code mapping check passed for 7 of 7 sample codes.")}>Test Material Mapping</Button>
            <Button variant="outline" onClick={() => toast.message("Sample of 3 records retrieved — not applied.")}>Preview Stock Data</Button>
            <Button onClick={() => toast.success("Integration settings saved.")}>Save Configuration</Button>
            <StatusPill status={erp.enabled ? erp.status : "Not Configured"} />
            <span className="text-muted-foreground text-xs">Last checked {dmy(erp.lastCheck)} — a past success does not guarantee current connectivity.</span>
          </div>
        </Section>
      ) : null}

      <Drawer open={view !== null} onOpenChange={(o) => !o && setView(null)} title={view?.ref ?? ""} description={view ? `${view.source} · as of ${dmy(view.asOf)} · ${view.sourceRef}` : ""} footer={view && planId && plan ? <Button asChild><Link href={`${ROUTES.PURCHASE_PLANNING}/${planId}?mode=edit&tab=Stock+Availability`}>Return to Planning</Link></Button> : null}>
        {view ? (
          <>
            <StatusPill status={view.status} />
            <MiniTable head={[{ label: "Material" }, { label: "Spec" }, { label: "Available", align: "right" }, { label: "Pending", align: "right" }]}>
              {view.rows.map((r) => {
                const m = materials.find((x) => x.id === r.materialId);
                return <tr key={r.materialId}><td className="font-medium">{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.width} cm</td><td className="text-right tabular-nums">{r.available === null ? "—" : boxQty(r.available)}</td><td className="text-right tabular-nums">{r.pending === null ? "—" : boxQty(r.pending)}</td></tr>;
              })}
            </MiniTable>
            <p className="text-muted-foreground text-xs">Snapshots are read-only. A dash means the balance was missing in the source and is not treated as zero.</p>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
