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

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-border border-b px-5 py-3.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {subtitle ? <p className="text-muted-foreground text-xs">{subtitle}</p> : null}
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
  /** Live administration figures; null when the user cannot see administration. */
  admin: AdminSummary | null;
}

export function ErpOverview({ branchName, demandRows, mrpRows, stockRows, admin }: ErpOverviewProps) {
  const f = overviewFigures({ demand: demandRows, mrp: mrpRows, stock: stockRows });

  return (
    <div className="space-y-6">
      <section className="from-brand-from to-brand-to relative overflow-hidden rounded-2xl bg-gradient-to-r px-6 py-7 text-white shadow-sm sm:px-8">
        <div className="relative z-10 max-w-2xl space-y-1.5">
          <p className="text-xs font-medium tracking-widest text-white/70 uppercase">Management overview · {branchName}</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Manufacturing Operations</h1>
          <p className="text-sm text-white/80">Demand, materials, production and dispatch at a glance. Operational quantities only — no financial values.</p>
        </div>
        <div className="relative z-10 mt-5 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span>
            <span className="text-white/70">Delivery completion </span>
            <strong className="tabular-nums">{f.pct.toFixed(1)}%</strong>
          </span>
          <span>
            <span className="text-white/70">Pending supply </span>
            <strong className="tabular-nums">{fmt(f.pending)} PCS</strong>
          </span>
          <span>
            <span className="text-white/70">Screens </span>
            <strong className="tabular-nums">{ALL_SCREENS.length}</strong>
          </span>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Customer demand" value={fmt(f.demand)} hint="PCS this period" icon={ClipboardListIcon} />
        <Kpi label="Delivered" value={fmt(f.delivered)} hint="From confirmed challans" icon={TruckIcon} tone="success" />
        <Kpi label="Net production need" value={fmt(f.net)} hint="PCS after FG and backlog" icon={FactoryIcon} />
        <Kpi label="Material alerts" value={String(f.shortages.length + f.lowStock.length)} hint={`${f.shortages.length} short · ${f.lowStock.length} below minimum`} icon={AlertTriangleIcon} tone={f.shortages.length + f.lowStock.length > 0 ? "warning" : "success"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Panel title="Delivery progress" subtitle="Delivered against customer demand">
            <ul className="space-y-5">
              {demandRows.map((r) => {
                const delivered = n(r, "delivered");
                const revised = n(r, "revised");
                const pct = completionPct(delivered, revised);
                return (
                  <li key={text(r.customer) + text(r.sku)}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{short(text(r.customer))}</span>
                        <span className="text-muted-foreground"> · {short(text(r.sku))}</span>
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {fmt(delivered)} / {fmt(revised)} · {pendingSupply(revised, delivered) > 0 ? `${fmt(pendingSupply(revised, delivered))} pending` : "complete"}
                      </span>
                    </div>
                    <div className="bg-muted mt-2 h-2 overflow-hidden rounded-full" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                      <div className="bg-primary h-full rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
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
            <Panel title="Active users by branch">
              {admin.usersByBranch.length === 0 ? (
                <p className="text-muted-foreground text-sm">No active users.</p>
              ) : (
                <ul className="divide-border divide-y text-sm">
                  {admin.usersByBranch.map((b) => (
                    <li key={b.key} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0 truncate">{b.label}</span>
                      <span className="shrink-0 font-medium tabular-nums">{b.count}</span>
                    </li>
                  ))}
                </ul>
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
