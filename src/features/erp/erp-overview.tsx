import { AlertTriangleIcon, ClipboardListIcon, FactoryIcon, TruckIcon, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { completionPct, freeStock, pendingSupply, shortage } from "./calcs";
import { DEMAND_ROWS } from "./screens-planning";
import { ALL_SCREENS, overviewFigures } from "./index";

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

export function ErpOverview() {
  const f = overviewFigures();

  return (
    <div className="space-y-6">
      <section className="from-brand-from to-brand-to relative overflow-hidden rounded-2xl bg-gradient-to-r px-6 py-7 text-white shadow-sm sm:px-8">
        <div className="relative z-10 max-w-2xl space-y-1.5">
          <p className="text-xs font-medium tracking-widest text-white/70 uppercase">Management overview</p>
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
              {DEMAND_ROWS.map((r) => {
                const pct = completionPct(r.delivered, r.revised);
                return (
                  <li key={r.customer + r.sku}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{short(r.customer)}</span>
                        <span className="text-muted-foreground"> · {short(r.sku)}</span>
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {fmt(r.delivered)} / {fmt(r.revised)} · {pendingSupply(r.revised, r.delivered) > 0 ? `${fmt(pendingSupply(r.revised, r.delivered))} pending` : "complete"}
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
                  <li key={r.code} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate">{r.name}</span>
                    <span className="text-destructive shrink-0 font-medium tabular-nums">
                      −{fmt(shortage(r.required, freeStock(r.approved, r.reserved)))} {r.uom}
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
                  <li key={r.code} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate">{r.name}</span>
                    <span className="text-warning shrink-0 font-medium tabular-nums">
                      {fmt(freeStock(r.approved, r.reserved))} / {fmt(r.min)} {r.uom}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
