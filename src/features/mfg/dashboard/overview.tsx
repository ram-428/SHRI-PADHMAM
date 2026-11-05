"use client";

import { ArrowRightIcon, CalculatorIcon, FlaskConicalIcon, ShoppingCartIcon } from "lucide-react";
import Link from "next/link";

import { StatCard, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { publicEnv } from "@/config/public-env";
import { ROUTES } from "@/constants/routes";
import { MOCK_ACTOR } from "@/mocks/data";

import { availabilityOf, requirements } from "../planning";
import { dmy, inr } from "../format";
import { useAppStore } from "../store";

function dashboardGreeting(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now),
  );
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const date = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(now);
  return { hello, date };
}

export function Overview() {
  const { costings, revisions, plans, boms, snapshots, customers, products } = useAppStore();

  const shortagePlans = plans.filter((p) => {
    const reqs = requirements(boms.find((b) => b.id === p.bomId), p.qty, snapshots.find((s) => s.id === p.snapshotId));
    return availabilityOf(p, reqs) === "Shortage Identified";
  }).length;
  const recent = [...costings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const { hello, date } = dashboardGreeting();
  const name = `${MOCK_ACTOR.user.firstName} ${MOCK_ACTOR.user.lastName}`;

  return (
    <>
      <section className="dashboard-greeting rounded-xl px-5 py-4 sm:px-6">
        <p className="text-muted-foreground text-sm">{date}</p>
        <h1 className="text-foreground mt-1 text-2xl font-semibold tracking-tight">
          {hello}, {name}
        </h1>
        <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
          Management snapshot for {publicEnv.NEXT_PUBLIC_APP_NAME}. Every figure comes from the same demo records.
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Draft Costings" value={costings.filter((c) => c.status === "Draft").length} tone="warning" />
        <StatCard label="Finalized Costings" value={costings.filter((c) => c.status === "Finalized").length} tone="success" />
        <StatCard label="Draft Re-Engineering Revisions" value={revisions.filter((r) => r.status === "Draft").length} />
        <StatCard label="Purchase Plans with Shortage" value={shortagePlans} tone="warning" />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {[
          { href: ROUTES.COSTING_NEW, icon: CalculatorIcon, title: "New Costing", text: "Customer → product → paper layers → supplier rates → selling price." },
          { href: ROUTES.REENGINEERING_NEW, icon: FlaskConicalIcon, title: "New Re-Engineering", text: "Start from a saved costing and test alternative GSM/BF grades." },
          { href: ROUTES.PURCHASE_PLANNING_NEW, icon: ShoppingCartIcon, title: "New Purchase Plan", text: "SKU + quantity → BOM → stock comparison → shortages → indent." },
        ].map((a) => (
          <Link key={a.href} href={a.href} className="group">
            <Card className="hover:border-primary h-full space-y-2 p-4 transition-colors">
              <a.icon className="text-primary size-5" />
              <p className="font-semibold">{a.title}</p>
              <p className="text-muted-foreground text-sm">{a.text}</p>
              <span className="text-primary inline-flex items-center gap-1 text-xs font-medium">Open <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
            </Card>
          </Link>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="border-border flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Recent costings</p>
          <Button asChild variant="ghost" size="sm"><Link href={ROUTES.COSTING}>View all</Link></Button>
        </div>
        <ul className="divide-border divide-y">
          {recent.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <Link href={`${ROUTES.COSTING}/${c.id}`} className="text-primary font-medium hover:underline">{c.no}</Link>
                <span className="text-muted-foreground"> · {customers.find((x) => x.id === c.customerId)?.name} · {products.find((x) => x.id === c.productId)?.sku} · {dmy(c.date)}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="tabular-nums">{inr(c.result?.sellingPrice)} / box</span>
                <StatusPill status={c.status} />
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
