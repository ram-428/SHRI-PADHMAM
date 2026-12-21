"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  DataGrid,
  FilterBar,
  FilterField,
  Modal,
  Notice,
  PageTitle,
  SearchBox,
  SelectBox,
  StatusPill,
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { formatDate } from "@/utils/format";

import { deleteIndentAction } from "../actions";
import { monthLabel, type IndentListItem } from "../definitions";

const entryHref = (query: Record<string, string>) =>
  `${ROUTES.CUSTOMER_INDENT_ENTRY}?${new URLSearchParams(query).toString()}`;

interface ManageIndentsProps {
  indents: IndentListItem[];
  branchName: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

/** Manage Indents: every indent of the selected branch, newest first. */
export function ManageIndents({
  indents,
  branchName,
  canCreate,
  canEdit,
  canDelete,
}: ManageIndentsProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState("");
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState<IndentListItem | null>(null);
  const [pending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);

  const customers = useMemo(
    () => [...new Map(indents.map((i) => [i.customer, i.customerName])).entries()],
    [indents],
  );
  const rows = indents.filter(
    (i) =>
      (!customer || i.customer === customer) &&
      (!status || i.status === status) &&
      (!search ||
        `${i.no} ${i.customerName} ${monthLabel(i.month)} ${i.date} ${formatDate(i.date)}`
          .toLowerCase()
          .includes(search.toLowerCase())),
  );

  const columns: Column<IndentListItem>[] = [
    {
      key: "no",
      header: "Indent No.",
      sort: (r) => r.no,
      render: (r) => <span className="font-medium tabular-nums">{r.no}</span>,
    },
    { key: "date", header: "Entry Date", sort: (r) => r.date, render: (r) => formatDate(r.date) },
    {
      key: "customer",
      header: "Customer",
      sort: (r) => r.customerName,
      render: (r) => r.customerName,
    },
    {
      key: "month",
      header: "Firm Month",
      sort: (r) => r.month,
      render: (r) => monthLabel(r.month),
    },
    {
      key: "status",
      header: "Status",
      sort: (r) => r.status,
      render: (r) => <StatusPill status={r.status} />,
    },
    {
      key: "skus",
      header: "SKUs",
      align: "right",
      sort: (r) => r.skuCount,
      render: (r) => <span className="tabular-nums">{r.skuCount}</span>,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <ActionIcons
          className="justify-start"
          label={`Indent ${r.no}`}
          onView={() => router.push(entryHref({ id: r.publicId }))}
          onEdit={
            canEdit ? () => router.push(entryHref({ id: r.publicId, mode: "edit" })) : undefined
          }
          onDelete={canDelete && r.status === "Draft" ? () => setDeleting(r) : undefined}
        >
          {canCreate && r.status === "Submitted" ? (
            <Button asChild variant="ghost" size="sm" className="text-primary">
              <Link href={entryHref({ customer: r.customer, month: r.month })}>New entry</Link>
            </Button>
          ) : null}
        </ActionIcons>
      ),
    },
  ];

  function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      const result = await deleteIndentAction({ publicId: target.publicId });
      if (!result.success) {
        toast.error(result.errors.find((e) => e.field === "root")?.message ?? result.message);
        return;
      }
      toast.success(`Deleted draft ${target.no}`);
      setDeleting(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title="Manage Indents"
        description={`Customer indents of ${branchName}, newest first. Open Edit in the action column to change a draft or a submitted indent.`}
        actions={
          canCreate ? (
            <Button
              loading={creating}
              onClick={() => {
                setCreating(true);
                router.push(ROUTES.CUSTOMER_INDENT_ENTRY);
              }}
            >
              <PlusIcon className="size-4" aria-hidden="true" />
              {creating ? "Loading…" : "New Indent"}
            </Button>
          ) : undefined
        }
      />
      <Notice>
        Use the edit icon to change a draft or a submitted indent. Only a draft can be deleted.
      </Notice>
      <FilterBar
        onReset={() => {
          setSearch("");
          setCustomer("");
          setStatus("");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search indents" />
        <FilterField label="Customer">
          <SelectBox value={customer} onChange={(e) => setCustomer(e.target.value)}>
            <option value="">All</option>
            {customers.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectBox>
        </FilterField>
        <FilterField label="Status">
          <SelectBox value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="Draft">Draft</option>
            <option value="Submitted">Submitted</option>
          </SelectBox>
        </FilterField>
      </FilterBar>
      <DataGrid
        rows={rows}
        columns={columns}
        rowKey={(r) => r.publicId}
        resetKey={`${search}|${customer}|${status}`}
        onRowClick={(r) => router.push(entryHref({ id: r.publicId }))}
        empty="No indents yet. Click New Indent to create one."
      />

      {deleting ? (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open && !pending) setDeleting(null);
          }}
          size="sm"
          title={`Delete draft ${deleting.no}?`}
          description="This permanently removes the draft. It cannot be undone."
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleting(null)} disabled={pending}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete} loading={pending}>
                {pending ? "Deleting…" : "Delete"}
              </Button>
            </>
          }
        >
          <p className="text-sm">
            The draft for <strong>{deleting.customerName}</strong> ({monthLabel(deleting.month)})
            will be deleted.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
