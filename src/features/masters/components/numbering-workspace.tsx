"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { DataGrid, Field, Modal, Notice, PageTitle, SearchBox, type Column } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { NumberingRow } from "@/server/services/masters";

import { saveNumberingAction } from "../actions";
import { MASTER_DEFS, type MasterContext } from "../definitions";

const pad = (v: string) => String(Number(v) || 1).padStart(5, "0");

interface NumberingWorkspaceProps {
  rows: NumberingRow[];
  ctx: MasterContext;
  canEdit: boolean;
}

/** Document Numbering: one predefined row per ERP document; only the starting sequence is editable. */
export function NumberingWorkspace({ rows, ctx, canEdit }: NumberingWorkspaceProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<NumberingRow | null>(null);
  const [serial, setSerial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const preview = (doc: string, seq: string) => `${ctx.branchCode}-${doc}-${ctx.numberingYear}-${seq}`;

  const save = () =>
    startTransition(async () => {
      if (!editing) return;
      setError(null);
      const result = await saveNumberingAction({ document: editing.document, startSerial: serial });
      if (!result.success) {
        const message = result.errors[0]?.message ?? result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Starting Sequence saved successfully");
      setEditing(null);
      router.refresh();
    });

  const visible = rows.filter((r) => `${r.document} ${r.title}`.toLowerCase().includes(query.toLowerCase()));
  const columns: Column<NumberingRow>[] = [
    { key: "branch", header: "Branch (Read-only)", render: () => <span className="font-medium">{ctx.branchCode}</span> },
    { key: "title", header: "ERP Module / Transaction Type", render: (r) => r.title },
    { key: "document", header: "Abbreviation", render: (r) => <span className="font-medium">{r.document}</span> },
    { key: "year", header: "Year", render: () => ctx.numberingYear },
    { key: "seq", header: "Starting Sequence", render: (r) => <span className="tabular-nums">{pad(r.startSerial)}</span> },
    { key: "preview", header: "Number Preview", render: (r) => <span className="font-medium tabular-nums">{preview(r.document, pad(r.startSerial))}</span> },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setSerial(pad(r.startSerial));
            setError(null);
            setEditing(r);
          }}
        >
          {canEdit ? "Configure Sequence" : "View"}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageTitle title={MASTER_DEFS["number-settings"].title} description="ERP transaction types are predefined. Configure only the starting sequence for the selected branch." />
      <Notice>
        <strong>Active Branch:</strong> {ctx.branchCode} · {ctx.branchName} &nbsp;|&nbsp; <strong>Company:</strong> {ctx.companyName} &nbsp;|&nbsp; <strong>Numbering Year:</strong> {ctx.numberingYear}. The branch is the one selected in the header dropdown.
      </Notice>
      <Card className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchBox value={query} onChange={setQuery} placeholder="Find document type…" />
          <span className="text-muted-foreground text-xs">{visible.length} ERP transaction types</span>
        </div>
        <DataGrid rows={visible} columns={columns} rowKey={(r) => r.document} resetKey={query} />
      </Card>

      {editing ? (
        <Modal
          open
          onOpenChange={(isOpen) => {
            if (!isOpen && !pending) setEditing(null);
          }}
          size="lg"
          title="Configure Starting Sequence"
          description="Branch, module, document type, abbreviation and numbering year are filled in automatically. Only Starting Sequence can be changed."
          footer={
            <>
              <Button variant="outline" onClick={() => setEditing(null)} disabled={pending}>
                {canEdit ? "Cancel" : "Close"}
              </Button>
              {canEdit ? (
                <Button onClick={save} disabled={pending}>
                  {pending ? "Saving…" : "Save Starting Sequence"}
                </Button>
              ) : null}
            </>
          }
        >
          <div className="space-y-5">
            {error ? <Notice tone="destructive">{error}</Notice> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company" hint="From Company Profile">
                <Input value={ctx.companyName} readOnly disabled />
              </Field>
              <Field label="Branch" hint="Branch selected in the header">
                <Input value={`${ctx.branchCode} · ${ctx.branchName}`} readOnly disabled />
              </Field>
              <Field label="Module / Transaction Type" hint="Predefined ERP transaction">
                <Input value={editing.title} readOnly disabled />
              </Field>
              <Field label="Module Abbreviation">
                <Input value={editing.document} readOnly disabled />
              </Field>
              <Field label="Numbering Year" hint="Calculated from the year settings in Company Profile">
                <Input value={ctx.numberingYear} readOnly disabled />
              </Field>
              <Field label="Starting Sequence" required hint="The only editable value. Digits, e.g. 00001.">
                <Input value={serial} inputMode="numeric" maxLength={9} disabled={!canEdit} onChange={(e) => setSerial(e.target.value.replace(/\D/g, ""))} />
              </Field>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Document Number Preview</h3>
              <p className="bg-primary/10 inline-block rounded-lg px-4 py-3 text-lg font-bold tracking-wide tabular-nums">{preview(editing.document, pad(serial))}</p>
              <p className="text-muted-foreground mt-2 text-xs">The ERP increments the sequence as transactions are numbered. The numbering year follows the Company Profile settings.</p>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
