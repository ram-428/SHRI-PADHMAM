import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { enterPlaceholder } from "@/lib/form-fields";
import { cn } from "@/lib/utils";

function withFieldPlaceholder(node: ReactNode, label: string): ReactNode {
  if (Array.isArray(node)) {
    return node.map((child) => withFieldPlaceholder(child, label));
  }
  if (!isValidElement(node)) {
    return node;
  }
  if (node.type === "div" || node.type === "span") {
    const props = node.props as { children?: ReactNode };
    return cloneElement(
      node as ReactElement<{ children?: ReactNode }>,
      {},
      Children.map(props.children, (child) => withFieldPlaceholder(child, label)),
    );
  }
  const isText = node.type === "input" || node.type === "textarea" || node.type === Input || node.type === Textarea;
  if (!isText) {
    return node;
  }
  const props = node.props as { placeholder?: string; type?: string };
  if (props.placeholder || props.type === "date" || props.type === "file" || props.type === "password") {
    return node;
  }
  return cloneElement(node as ReactElement<{ placeholder?: string }>, {
    placeholder: enterPlaceholder(label),
  });
}

interface FormFieldProps {
  /** Must match the control's id so the label activates the correct input. */
  htmlFor: string;
  label: string;
  children: ReactNode;
  required?: boolean;
  /** Server- or client-side validation message for this field. */
  error?: string;
  hint?: string;
  className?: string;
  /** Spans both columns of a two-column form grid. */
  fullWidth?: boolean;
  /** Keeps the label for assistive tech while the visible cue lives in the control. */
  hideLabel?: boolean;
}

/**
 * One labelled control with its hint and error slot. The error is wired to the
 * input through aria-describedby by convention: controls set
 * `aria-invalid` and `aria-describedby={`${id}-error`}`.
 */
export function FormField({
  htmlFor,
  label,
  children,
  required = false,
  error,
  hint,
  className,
  fullWidth = false,
  hideLabel = false,
}: FormFieldProps) {
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;

  return (
    <div className={cn("space-y-1.5", fullWidth && "sm:col-span-2", className)}>
      <Label htmlFor={htmlFor} required={required} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </Label>
      {withFieldPlaceholder(children, label)}
      {hint && !error ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-destructive text-xs font-medium">
          {error}
        </p>
      ) : null}
    </div>
  );
}
