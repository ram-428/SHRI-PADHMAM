"use client";

import { useState } from "react";

import { SearchBox, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { boxSpec } from "../calc";
import { dmy, inr } from "../format";
import { useAppStore } from "../store";

/** Searchable list of existing costings — a re-engineering always starts from one. */
export function CostingPicker({ onContinue, onCancel }: { onContinue: (costingId: string) => void; onCancel?: () => void }) {
  const { costings, customers, products } = useAppStore();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string>("");

  const rows = costings.filter((c) => {
    const cust = customers.find((x) => x.id === c.customerId)?.name ?? "";
    const prod = products.find((x) => x.id === c.productId);
    const needle = q.toLowerCase();
    return !needle || [c.no, cust, prod?.sku, prod?.name].some((t) => t?.toLowerCase().includes(needle));
  });
  const chosen = costings.find((c) => c.id === selected);

  return (
    <div className="space-y-3">
      <SearchBox value={q} onChange={setQ} placeholder="Search costing no., customer or SKU" />
      <div className="border-border max-h-72 divide-y overflow-y-auto rounded-lg border" role="radiogroup" aria-label="Original costing">
        {rows.length === 0 ? <p className="text-muted-foreground p-6 text-center text-sm">No saved costings match.</p> : null}
        {rows.map((c) => {
          const p = products.find((x) => x.id === c.productId);
          return (
            <label key={c.id} className={cn("hover:bg-muted/50 flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm", selected === c.id && "bg-primary/5")}>
              <input type="radio" name="costing" checked={selected === c.id} onChange={() => setSelected(c.id)} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {c.no} <span className="text-muted-foreground font-normal">· {dmy(c.date)}</span>
                </p>
                <p className="text-muted-foreground truncate text-xs">
                  {customers.find((x) => x.id === c.customerId)?.name} · {p?.sku} · {p ? boxSpec(p) : ""}
                </p>
              </div>
              <span className="tabular-nums">{inr(c.result?.mfgCost)}</span>
              <StatusPill status={c.status} />
            </label>
          );
        })}
      </div>
      {chosen ? (
        <p className="text-muted-foreground text-xs">
          Customer, product, paper configuration, original costs and profit will load automatically from {chosen.no} — nothing needs to be re-entered.
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button disabled={!selected} onClick={() => onContinue(selected)}>
          Continue to Re-Engineering
        </Button>
      </div>
    </div>
  );
}
