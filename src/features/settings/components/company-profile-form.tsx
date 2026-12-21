"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, SelectBox } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveMasterAction } from "@/features/masters/actions";
import { INDIAN_STATES, MASTER_DEFS } from "@/features/masters/definitions";
import { SearchSelect } from "@/features/masters/components/search-select";

const MONTHS = [
  ["1", "January"],
  ["2", "February"],
  ["3", "March"],
  ["4", "April"],
  ["5", "May"],
  ["6", "June"],
  ["7", "July"],
  ["8", "August"],
  ["9", "September"],
  ["10", "October"],
  ["11", "November"],
  ["12", "December"],
] as const;

interface CompanyProfileFormProps {
  readonly values: Record<string, string>;
  readonly canEdit: boolean;
}

/** Company name, registered address and numbering year, kept in Settings. */
export function CompanyProfileForm({ values, canEdit }: CompanyProfileFormProps) {
  const router = useRouter();
  const [form, setForm] = useState(values);
  const [pending, startTransition] = useTransition();
  const yearLocked = form.yearType !== "Custom Year";

  const set = (key: string, value: string) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "yearType" && value === "Calendar Year") {
        next.startMonth = "1";
        next.startDay = "1";
      }
      if (key === "yearType" && value === "Financial Year") {
        next.startMonth = "4";
        next.startDay = "1";
      }
      return next;
    });
  };

  const save = () => {
    startTransition(async () => {
      const result = await saveMasterAction({
        slug: "companies",
        id: form.id || null,
        active: true,
        values: form,
      });
      if (!result.success) {
        toast.error(
          result.errors.find((error) => error.field === "root")?.message ?? result.message,
        );
        return;
      }
      toast.success("Company Profile saved.");
      router.refresh();
    });
  };

  return (
    <>
      {pending ? (
        <div className="bg-background/60 fixed inset-0 z-[70] flex items-center justify-center">
          <div className="bg-card flex items-center gap-3 rounded-xl border px-5 py-4 shadow-lg">
            <Spinner className="size-5" label="Updating" />
            <p className="text-sm font-medium">Updating…</p>
          </div>
        </div>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Company details</CardTitle>
          <CardDescription>{MASTER_DEFS.companies.note}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Company Name" required className="sm:col-span-2">
            <Input
              value={form.name ?? ""}
              disabled={!canEdit}
              onChange={(event) => set("name", event.target.value)}
            />
          </Field>
          <Field label="Registered Address Line 1" required className="sm:col-span-2">
            <Input
              value={form.address1 ?? ""}
              disabled={!canEdit}
              onChange={(event) => set("address1", event.target.value)}
            />
          </Field>
          <Field label="Registered Address Line 2" className="sm:col-span-2">
            <Input
              value={form.address2 ?? ""}
              disabled={!canEdit}
              onChange={(event) => set("address2", event.target.value)}
            />
          </Field>
          <Field label="City / Town" required>
            <Input
              value={form.city ?? ""}
              disabled={!canEdit}
              onChange={(event) => set("city", event.target.value)}
            />
          </Field>
          <Field label="District">
            <Input
              value={form.district ?? ""}
              disabled={!canEdit}
              onChange={(event) => set("district", event.target.value)}
            />
          </Field>
          <Field label="State / Union Territory" required>
            <SearchSelect
              value={form.state ?? ""}
              disabled={!canEdit}
              options={INDIAN_STATES.map((state) => ({ value: state, label: state }))}
              onChange={(value) => set("state", value)}
              placeholder="Select State / UT…"
              ariaLabel="State / Union Territory"
            />
          </Field>
          <Field label="PIN Code" required>
            <Input
              value={form.pincode ?? ""}
              disabled={!canEdit}
              inputMode="numeric"
              maxLength={6}
              onChange={(event) =>
                set("pincode", event.target.value.replace(/\D/g, "").slice(0, 6))
              }
            />
          </Field>
          <Field label="Country">
            <Input value="India" readOnly disabled />
          </Field>
          <Field label="Numbering Year Type" required>
            <SelectBox
              value={form.yearType ?? "Financial Year"}
              disabled={!canEdit}
              onChange={(event) => set("yearType", event.target.value)}
            >
              <option>Calendar Year</option>
              <option>Financial Year</option>
              <option>Custom Year</option>
            </SelectBox>
          </Field>
          <Field label="Numbering Year Start Month" required>
            <SelectBox
              value={form.startMonth ?? "4"}
              disabled={!canEdit || yearLocked}
              onChange={(event) => set("startMonth", event.target.value)}
            >
              {MONTHS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Numbering Year Start Day" required>
            <Input
              value={form.startDay ?? "1"}
              disabled={!canEdit || yearLocked}
              inputMode="numeric"
              maxLength={2}
              onChange={(event) =>
                set("startDay", event.target.value.replace(/\D/g, "").slice(0, 2))
              }
            />
          </Field>
          <Field label="Year Shown in Document Number" required>
            <SelectBox
              value={form.yearLabel ?? "Starting Year"}
              disabled={!canEdit}
              onChange={(event) => set("yearLabel", event.target.value)}
            >
              <option>Starting Year</option>
              <option>Ending Year</option>
            </SelectBox>
          </Field>
          {canEdit ? (
            <div className="sm:col-span-2">
              <Button onClick={save} loading={pending}>
                {pending ? "Updating…" : "Save Company Profile"}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
