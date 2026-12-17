"use client";

import { EyeIcon, PencilIcon, PrinterIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ActionIconsProps {
  /** Record name, used in the button labels read by screen readers ("View Item ITM0001"). */
  label: string;
  onView?: () => void;
  /** Omit when the user may not edit this record. */
  onEdit?: () => void;
  /** Omit when the record has nothing to print. */
  onPrint?: () => void;
  /** Omit when the record cannot be deleted. */
  onDelete?: () => void;
  /** Extra controls after the icons (e.g. a "more actions" menu). */
  children?: ReactNode;
  className?: string;
}

/** Row actions as icons: eye = view, pencil = edit, printer = print, bin = delete. */
export function ActionIcons({ label, onView, onEdit, onPrint, onDelete, children, className }: ActionIconsProps) {
  return (
    <div className={cn("flex items-center justify-end gap-0.5", className)} onClick={(e) => e.stopPropagation()}>
      {onView ? (
        <Button variant="ghost" size="icon" className="size-8" aria-label={`View ${label}`} title="View" onClick={onView}>
          <EyeIcon className="size-4" />
        </Button>
      ) : null}
      {onEdit ? (
        <Button variant="ghost" size="icon" className="text-primary hover:text-primary size-8" aria-label={`Edit ${label}`} title="Edit" onClick={onEdit}>
          <PencilIcon className="size-4" />
        </Button>
      ) : null}
      {onPrint ? (
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Print ${label}`} title="Print" onClick={onPrint}>
          <PrinterIcon className="size-4" />
        </Button>
      ) : null}
      {onDelete ? (
        <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8" aria-label={`Delete ${label}`} title="Delete" onClick={onDelete}>
          <Trash2Icon className="size-4" />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
