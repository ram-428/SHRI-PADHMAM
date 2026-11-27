import { AlertTriangleIcon, Building2Icon, ClipboardListIcon, FactoryIcon, ShieldCheckIcon, TruckIcon, UsersIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { completionPct, freeStock, pendingSupply, shortage } from "./calcs";
import { ROUTES } from "@/constants/routes";
import type { AdminSummary } from "@/server/services/dashboard";

import { n } from "./helpers";
import { ALL_SCREENS, overviewFigures } from "./index";
import type { Row } from "./types";

const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
const short = (name: string) => name.replace(/^[A-Z]+-\d+\s+/, "");

function Kpi({ label, value, hint, icon: Icon, tone = "primary" }: { label: string; value: string; hint: string; icon: LucideIcon; tone?: "primary" | "warning" | "destructive" | "success" }) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    warning: "bg-warning/15 text-warning",
    destructive: "bg-destructive/10 text-destructive",
    success: "bg-success/15 text-success",
  } as const;
  return (
    <Card className="flex items-start gap-4 p-5">
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", tones[tone])} aria-hidden="true">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>
      </div>
    </Card>
  );
}

function Meter({ pct }: { pct: number }) {
  const width = Math.max(0, Math.min(100, pct));
  return (
    <div className="dash-track mt-2 h-3 overflow-hidden rounded-full" role="progressbar" aria-valuenow={Math.round(width)} aria-valuemin={0} aria-valuemax={100}>
      <div className="dash-fill h-full rounded-full" style={{ width: `${width}%` }} />
    </div>
  );
}

function ShareBars({ items }: { items: readonly { key: string; label: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="dash-ink min-w-0 truncate font-medium">{item.label}</span>
            <span className="dash-ink shrink-0 text-xs font-semibold tabular-nums">{item.count}</span>
          </div>
          <div className="dash-track mt-2 h-3 overflow-hidden rounded-full" role="img" aria-label={`${item.label}: ${item.count}`}>
            <div className="dash-fill h-full rounded-full" style={{ width: `${(item.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

interface AreaPoint {
  readonly label: string;
  readonly demand: number;
  readonly delivered: number;
}

function parseDay(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
}

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Daily demand (indent lines) and confirmed dispatch, or null when neither has a date. */
function dailyAreaPoints(headers: readonly Row[], lines: readonly Row[], challans: readonly Row[]): AreaPoint[] | null {
  const dateByNo = new Map<string, string>();
  for (const header of headers) {
    const day = parseDay(header.date);
    const no = String(header.no ?? "");
    if (day && no) dateByNo.set(no, day);
  }
  const demand = new Map<string, number>();
  const delivered = new Map<string, number>();
  for (const line of lines) {
    const day = dateByNo.get(String(line.no ?? ""));
    if (!day) continue;
    demand.set(day, (demand.get(day) ?? 0) + n(line, "qty"));
  }
  for (const challan of challans) {
    if (String(challan.status ?? "") !== "Confirmed") continue;
    const day = parseDay(challan.date);
    if (!day) continue;
    delivered.set(day, (delivered.get(day) ?? 0) + n(challan, "dispatch"));
  }
  if (demand.size === 0 && delivered.size === 0) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const windowDays = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (13 - index));
    return localDay(date);
  });
  const inWindow = windowDays.some((day) => (demand.get(day) ?? 0) + (delivered.get(day) ?? 0) > 0);
  const axis = inWindow ? windowDays : [...new Set([...demand.keys(), ...delivered.keys()])].sort().slice(-14);
  return axis.map((day) => ({ label: day.slice(5), demand: demand.get(day) ?? 0, delivered: delivered.get(day) ?? 0 }));
}

function demandAreaPoints(rows: readonly Row[]): AreaPoint[] {
  return rows.map((row) => ({
    label: (short(text(row.customer)) || text(row.month) || "—").slice(0, 10),
    demand: n(row, "revised"),
    delivered: n(row, "delivered"),
  }));
}

function niceMax(values: readonly number[]): number {
  const max = Math.max(0, ...values);
  if (max <= 0) return 4;
  const exponent = 10 ** Math.floor(Math.log10(max));
  const fraction = max / exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * exponent;
}

function smoothPath(points: readonly { x: number; y: number }[], top: number, bottom: number): string {
  if (points.length === 0) return "";
  const clamp = (y: number) => Math.min(bottom, Math.max(top, y));
  let path = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] ?? points[index]!;
    const current = points[index]!;
    const next = points[index + 1]!;
    const after = points[index + 2] ?? next;
    const c1x = current.x + (next.x - previous.x) / 6;
    const c1y = clamp(current.y + (next.y - previous.y) / 6);
    const c2x = next.x - (after.x - current.x) / 6;
    const c2y = clamp(next.y - (after.y - current.y) / 6);
    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${next.x} ${next.y}`;
  }
  return path;
}

function AreaChart({ points }: { points: readonly AreaPoint[] }) {
  const width = 720;
  const height = 240;
  const left = 36;
  const right = 12;
  const top = 12;
  const bottom = 28;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const ceiling = niceMax(points.flatMap((point) => [point.demand, point.delivered]));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((step) => ceiling * step);
  const xAt = (index: number) => (points.length <= 1 ? left + plotWidth / 2 : left + (index / (points.length - 1)) * plotWidth);
  const yAt = (value: number) => top + plotHeight - (value / ceiling) * plotHeight;
  const toPoints = (key: "demand" | "delivered") => points.map((point, index) => ({ x: xAt(index), y: yAt(point[key]) }));
  const area = (key: "demand" | "delivered") => {
    const line = toPoints(key);
    const curve = smoothPath(line, top, top + plotHeight);
    const last = line[line.length - 1];
    const first = line[0];
    if (!curve || !first || !last) return "";
    return `${curve} L ${last.x} ${top + plotHeight} L ${first.x} ${top + plotHeight} Z`;
  };
  const labelStep = Math.max(1, Math.ceil(points.length / 8));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-64 w-full" role="img" aria-label="Area chart of demand and delivered quantity">
      <defs>
        <linearGradient id="area-demand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id="area-delivered" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.03" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => {
        const y = yAt(tick);
        return (
          <g key={tick}>
            <line x1={left} x2={width - right} y1={y} y2={y} stroke="#dbe3ee" strokeDasharray="4 6" />
            <text x={left - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="11">
              {tick >= 10 ? Math.round(tick) : tick}
            </text>
          </g>
        );
      })}
      <path d={area("delivered")} fill="url(#area-delivered)" className="area-fade" />
      <path d={area("demand")} fill="url(#area-demand)" className="area-fade" />
      <path d={smoothPath(toPoints("delivered"), top, top + plotHeight)} fill="none" stroke="#06b6d4" strokeWidth="2.5" pathLength="1" className="area-draw" />
      <path d={smoothPath(toPoints("demand"), top, top + plotHeight)} fill="none" stroke="#7c3aed" strokeWidth="2.5" pathLength="1" className="area-draw" />
      {points.map((point, index) =>
        index % labelStep === 0 || index === points.length - 1 ? (
          <text key={`${point.label}-${index}`} x={xAt(index)} y={height - 8} textAnchor="middle" fill="#94a3b8" fontSize="11">
            {point.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

function Ring({ pct }: { pct: number }) {
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const filled = (Math.max(0, Math.min(100, pct)) / 100) * circumference;
  return (
    <svg viewBox="0 0 72 72" className="dash-ring size-16 shrink-0" role="img" aria-label={`${pct.toFixed(0)} percent complete`}>
      <circle cx="36" cy="36" r={radius} fill="none" stroke="var(--ring-track)" strokeWidth="8" />
      <circle
        cx="36"
        cy="36"
        r={radius}
        fill="none"
        stroke="var(--ring-fill)"
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${circumference - filled}`}
        transform="rotate(-90 36 36)"
      />
      <text x="36" y="40" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="700">
        {Math.round(pct)}%
      </text>
    </svg>
  );
}

function Panel({ title, subtitle, aside, children }: { title: string; subtitle?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-border flex items-center justify-between gap-3 border-b px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle ? <p className="text-muted-foreground text-xs">{subtitle}</p> : null}
        </div>
        {aside}
      </div>
      <div className="p-5">{children}</div>
    </Card>
  );
}

const text = (v: unknown) => String(v ?? "");

interface ErpOverviewProps {
  /** Branch selected in the header; all figures are for this branch. */
  branchName: string;
  /** Rows of Demand Tracking, the MRP requirement grid and Stock Overview (saved data when available). */
  demandRows: readonly Row[];
  mrpRows: readonly Row[];
  stockRows: readonly Row[];
  /** Indent headers and SKU lines, used to plot demand by date. */
  indentHeaders: readonly Row[];
  indentLines: readonly Row[];
  /** Delivery challans, used to plot confirmed dispatch by date. */
  challanRows: readonly Row[];
  /** Live administration figures; null when the user cannot see administration. */
  admin: AdminSummary | null;
}

export function ErpOverview({ branchName, demandRows, mrpRows, stockRows, indentHeaders, indentLines, challanRows, admin }: ErpOverviewProps) {
  const f = overviewFigures({ demand: demandRows, mrp: mrpRows, stock: stockRows });
  const daily = dailyAreaPoints(indentHeaders, indentLines, challanRows);
  const areaPoints = daily ?? demandAreaPoints(demandRows);

  return (
    <div className="space-y-6">
      <section className="dashboard-greeting relative overflow-hidden rounded-2xl px-6 py-7 shadow-sm sm:px-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl space-y-1.5">
            <p className="dash-muted text-xs font-medium tracking-widest uppercase">Management overview · {branchName}</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Manufacturing Operations</h1>
            <p className="dash-muted text-sm">Demand, materials, production and dispatch at a glance. Operational quantities only — no financial values.</p>
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <span>
                <span className="dash-muted">Delivery completion </span>
                <strong className="tabular-nums">{f.pct.toFixed(1)}%</strong>
              </span>
              <span>
                <span className="dash-muted">Pending supply </span>
                <strong className="tabular-nums">{fmt(f.pending)} PCS</strong>
              </span>
              <span>
                <span className="dash-muted">Screens </span>
                <strong className="tabular-nums">{ALL_SCREENS.length}</strong>
              </span>
            </div>
          </div>
          <Ring pct={f.pct} />
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Customer demand" value={fmt(f.demand)} hint="PCS this period" icon={ClipboardListIcon} />
        <Kpi label="Delivered" value={fmt(f.delivered)} hint="From confirmed challans" icon={TruckIcon} tone="success" />
        <Kpi label="Net production need" value={fmt(f.net)} hint="PCS after FG and backlog" icon={FactoryIcon} />
        <Kpi label="Material alerts" value={String(f.shortages.length + f.lowStock.length)} hint={`${f.shortages.length} short · ${f.lowStock.length} below minimum`} icon={AlertTriangleIcon} tone={f.shortages.length + f.lowStock.length > 0 ? "warning" : "success"} />
      </div>

      <Panel title="Demand and dispatch" subtitle={daily ? "Last 14 days, or the latest dated records" : "Revised demand and delivered quantity"}>
        <div className="mb-3 flex flex-wrap gap-4 text-xs font-medium">
          <span className="inline-flex items-center gap-1.5 text-[#7c3aed]">
            <span className="size-2.5 rounded-full bg-[#7c3aed]" aria-hidden="true" />
            Demand
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#0891b2]">
            <span className="size-2.5 rounded-full bg-[#06b6d4]" aria-hidden="true" />
            Delivered
          </span>
        </div>
        {areaPoints.length === 0 ? (
          <p className="text-muted-foreground text-sm">No demand or dispatch recorded for this branch yet.</p>
        ) : (
          <AreaChart points={areaPoints} />
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Panel title="Delivery progress" subtitle="Delivered against customer demand" aside={<Ring pct={f.pct} />}>
            {demandRows.length === 0 ? (
              <p className="text-muted-foreground text-sm">No demand recorded for this branch.</p>
            ) : (
              <ul className="space-y-5">
                {demandRows.map((r) => {
                  const delivered = n(r, "delivered");
                  const revised = n(r, "revised");
                  const pct = completionPct(delivered, revised);
                  return (
                    <li key={text(r.customer) + text(r.sku)}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">
                          <span className="dash-ink font-medium">{short(text(r.customer))}</span>
                          <span className="text-muted-foreground"> · {short(text(r.sku))}</span>
                        </span>
                        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                          {fmt(delivered)} / {fmt(revised)} · {pendingSupply(revised, delivered) > 0 ? `${fmt(pendingSupply(revised, delivered))} pending` : "complete"}
                        </span>
                      </div>
                      <Meter pct={pct} />
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Panel title="Material shortages" subtitle="Requirement above free stock">
            {f.shortages.length === 0 ? (
              <p className="text-muted-foreground text-sm">No shortages.</p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {f.shortages.map((r) => (
                  <li key={text(r.code)} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate">{text(r.name)}</span>
                    <span className="text-destructive shrink-0 font-medium tabular-nums">
                      −{fmt(shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved"))))} {text(r.uom)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Below minimum stock" subtitle="Free stock under the minimum level">
            {f.lowStock.length === 0 ? (
              <p className="text-muted-foreground text-sm">All materials at or above minimum.</p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {f.lowStock.map((r) => (
                  <li key={text(r.code)} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate">{text(r.name)}</span>
                    <span className="text-warning shrink-0 font-medium tabular-nums">
                      {fmt(freeStock(n(r, "approved"), n(r, "reserved")))} / {fmt(n(r, "min"))} {text(r.uom)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
      {admin ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              <Kpi label="Users" value={String(admin.users.active)} hint={`in ${branchName} · ${admin.users.inactive} inactive`} icon={UsersIcon} />
              <Kpi label="Roles" value={String(admin.roles.active)} hint={`${admin.roles.inactive} inactive`} icon={ShieldCheckIcon} />
              <Kpi label="Branches" value={String(admin.branches.active)} hint={`${admin.branches.inactive} inactive`} icon={Building2Icon} />
            </div>
            <Panel title="Active users by branch" subtitle="Share of active accounts">
              {admin.usersByBranch.length === 0 ? (
                <p className="text-muted-foreground text-sm">No active users.</p>
              ) : (
                <ShareBars items={admin.usersByBranch} />
              )}
            </Panel>
          </div>
          <div className="lg:col-span-3">
            <Panel title="Recent administration activity" subtitle="From the audit log">
              {admin.activity.length === 0 ? (
                <p className="text-muted-foreground text-sm">No activity yet.</p>
              ) : (
                <ul className="divide-border divide-y text-sm">
                  {admin.activity.map((a) => (
                    <li key={a.key} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="font-medium">{a.summary ?? `${a.actionLabel} ${a.entityType}`}</span>
                        <span className="text-muted-foreground block text-xs">{a.actorName ?? "System"}</span>
                      </span>
                      <time className="text-muted-foreground shrink-0 text-xs tabular-nums" dateTime={a.createdAt}>
                        {new Date(a.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
              <Link href={ROUTES.USERS} className="text-primary mt-3 inline-block text-xs font-medium hover:underline">
                Manage users →
              </Link>
            </Panel>
          </div>
        </div>
      ) : null}
    </div>
  );
}
