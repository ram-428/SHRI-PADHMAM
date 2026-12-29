"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";

import {
  Building2Icon,
  CalendarIcon,
  CircleCheckIcon,
  HashIcon,
  MailIcon,
  PhoneIcon,
  ShieldCheckIcon,
  UserIcon,
} from "lucide-react";

import { FormActions } from "@/components/forms/form-actions";
import { FormField } from "@/components/forms/form-field";
import { FormSection } from "@/components/forms/form-section";
import { ViewFields } from "@/components/forms/view-fields";
import { FormDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createUserAction, updateUserAction } from "@/features/users/actions";
import { RECORD_STATUS_LABELS } from "@/constants/status";
import { SUCCESS_MESSAGES, USER_MESSAGES } from "@/constants/messages";
import {
  PHONE_DIGIT_COUNT,
  enterPlaceholder,
  phoneRegisterOptions,
  selectPlaceholder,
} from "@/lib/form-fields";
import { applyServerFieldErrors } from "@/lib/form-action-errors";
import { formatDate } from "@/utils/format";
import type { CreateUserResult, UserBranchOption, UserDetail, UserRoleOption } from "@/types/user";
import { createUserSchema, updateUserSchema, type CreateUserInput } from "@/validations/user";

const EMPTY_VALUES: CreateUserInput = {
  employeeCode: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  joinDate: "",
  branchPublicId: "",
  extraBranchPublicIds: [],
  rolePublicId: "",
};

const editSchema = updateUserSchema.omit({ publicId: true });

function valuesFromDetail(detail: UserDetail): CreateUserInput {
  return {
    ...EMPTY_VALUES,
    employeeCode: detail.employeeCode,
    firstName: detail.firstName,
    lastName: detail.lastName,
    email: detail.email,
    phone: detail.phone ?? "",
    joinDate: detail.joinDate ? detail.joinDate.slice(0, 10) : "",
    branchPublicId: detail.branch.publicId.trim(),
    extraBranchPublicIds: detail.branches.map((b) => b.publicId).filter((id) => id !== detail.branch.publicId),
    rolePublicId: detail.role.publicId.trim(),
  };
}

export type UserFormMode = "create" | "edit" | "view";

interface UserFormDialogProps {
  open: boolean;
  mode: UserFormMode;
  detail: UserDetail | null;
  isLoading?: boolean;
  branches: readonly UserBranchOption[];
  roles: readonly UserRoleOption[];
  /** Prefills Branch on Add user from the current workspace. */
  defaultBranchPublicId?: string;
  /** Only the offered branches can be ticked or unticked; the user's other branches stay as they are. */
  lockOtherBranches?: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (message: string, credentials?: CreatedUserCredentials) => void;
}

export interface CreatedUserCredentials {
  readonly email: string;
  readonly loginUrl: string;
  readonly temporaryPassword: string;
}

export function UserFormDialog({
  open,
  mode,
  detail,
  isLoading = false,
  branches,
  roles,
  defaultBranchPublicId = "",
  lockOtherBranches = false,
  onOpenChange,
  onSuccess,
}: UserFormDialogProps) {
  const readOnly = mode === "view";
  const [formError, setFormError] = useState<string | null>(null);

  const formValues = useMemo(() => {
    if (mode === "create" || !detail) {
      return {
        ...EMPTY_VALUES,
        branchPublicId: defaultBranchPublicId,
      };
    }
    return valuesFromDetail(detail);
  }, [mode, detail, defaultBranchPublicId]);

  const branchOptions = useMemo(() => {
    const options = branches.map((b) => ({ ...b, locked: false }));
    // Branches the user already has that are not on offer (inactive, or not the header branch).
    for (const b of detail?.branches ?? []) {
      if (options.some((o) => o.publicId === b.publicId)) continue;
      options.push({
        publicId: b.publicId,
        code: b.code,
        name: b.status === "ACTIVE" ? b.name : `${b.name} (inactive)`,
        locked: lockOtherBranches,
      });
    }
    return options;
  }, [branches, detail, lockOtherBranches]);

  const roleOptions = useMemo(() => {
    // Super Admin is seeded, not assigned from the user form.
    const visible = roles.filter((role) => !role.isSuperAdmin);
    if (detail && !visible.some((role) => role.publicId === detail.role.publicId)) {
      visible.push({
        publicId: detail.role.publicId,
        name: `${detail.role.name}${detail.role.status !== "ACTIVE" ? " (inactive)" : ""}`,
        slug: detail.role.slug,
        isSuperAdmin: detail.role.isSuperAdmin,
      });
    }
    return visible;
  }, [detail, roles]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(
      mode === "create" ? createUserSchema : editSchema,
    ) as unknown as Resolver<CreateUserInput>,
    defaultValues: formValues,
    values: formValues,
  });

  useEffect(() => {
    reset(formValues);
  }, [formValues, reset]);

  const title = mode === "create" ? "Add user" : mode === "edit" ? "Edit user" : "User details";

  const onSubmit = handleSubmit(async (values) => {
    if (readOnly) {
      return;
    }
    setFormError(null);

    if (mode === "edit" && detail) {
      const result = await updateUserAction({
        publicId: detail.publicId,
        employeeCode: values.employeeCode,
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        joinDate: values.joinDate,
        branchPublicId: values.branchPublicId,
        extraBranchPublicIds: values.extraBranchPublicIds,
        rolePublicId: values.rolePublicId,
      });

      if (!result.success) {
        if (result.errors.length > 0) {
          applyServerFieldErrors(result.errors, setError);
        }
        setFormError(result.message);
        return;
      }

      onSuccess(result.message);
      onOpenChange(false);
      return;
    }

    const result = await createUserAction(values);

    if (!result.success) {
      if (result.errors.length > 0) {
        applyServerFieldErrors(result.errors, setError);
      }
      setFormError(result.message);
      return;
    }

    const created = result.data as CreateUserResult;
    onSuccess(
      created.mailDelivered
        ? SUCCESS_MESSAGES.USER_WELCOME_SENT
        : created.mailConfigured
          ? USER_MESSAGES.WELCOME_EMAIL_FAILED
          : SUCCESS_MESSAGES.USER_WELCOME_LOCAL,
      created.temporaryPassword
        ? {
            email: created.email,
            loginUrl: created.loginUrl,
            temporaryPassword: created.temporaryPassword,
          }
        : undefined,
    );
    onOpenChange(false);
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setFormError(null);
        }
        onOpenChange(next);
      }}
      title={title}
      description={
        mode === "create"
          ? "A temporary password is generated and emailed with the sign-in link. It expires in 1 day. The person must change it on first sign-in."
          : mode === "edit"
            ? "The person signs in with this email address. A one-time password is emailed to them and expires in 1 day. They must choose their own password on first sign-in."
            : undefined
      }
      size="lg"
      isSubmitting={isSubmitting}
      footer={
        readOnly ? (
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : (
          <FormActions
            form="user-form"
            isSubmitting={isSubmitting || isLoading}
            submitLabel={mode === "create" ? "Create user" : "Save changes"}
            onCancel={() => onOpenChange(false)}
            disableSubmit={mode === "edit" && !isDirty}
          />
        )
      }
    >
      {mode !== "create" && !detail ? (
        <p className="text-muted-foreground text-sm">Loading user…</p>
      ) : readOnly && detail ? (
        <div className="space-y-5">
          <ViewFields
            items={[
              { label: "Employee Code", value: detail.employeeCode, icon: HashIcon },
              { label: "Email", value: detail.email, icon: MailIcon },
              { label: "First Name", value: detail.firstName, icon: UserIcon },
              { label: "Last Name", value: detail.lastName, icon: UserIcon },
              { label: "Phone", value: detail.phone, icon: PhoneIcon },
              {
                label: "Join Date",
                value: detail.joinDate ? formatDate(detail.joinDate.slice(0, 10)) : "",
                icon: CalendarIcon,
              },
              {
                label: detail.branches.length > 1 ? "Branches" : "Branch",
                value: detail.branches.map((b) => b.name).join(", "),
                icon: Building2Icon,
              },
              { label: "Role", value: detail.role.name, icon: ShieldCheckIcon },
              { label: "Status", value: RECORD_STATUS_LABELS[detail.status], icon: CircleCheckIcon },
            ]}
          />
        </div>
      ) : (
        <form
          id="user-form"
          key={mode === "create" ? "create" : (detail?.publicId ?? "edit")}
          onSubmit={onSubmit}
          className="space-y-6"
          noValidate
        >
          {formError ? (
            <div
              role="alert"
              className="border-destructive/30 bg-destructive/8 text-destructive rounded-xl border px-3 py-2 text-sm"
            >
              {formError}
            </div>
          ) : null}

          <FormSection title="Identity">
            <FormField
              htmlFor="employeeCode"
              label="Employee code"
              required
              error={errors.employeeCode?.message}
              hint="Staff reference only. Sign-in uses the email address."
            >
              <Input
                id="employeeCode"
                autoComplete="off"
                placeholder={enterPlaceholder("employee code")}
                disabled={readOnly || isSubmitting}
                aria-invalid={errors.employeeCode ? true : undefined}
                {...register("employeeCode")}
              />
            </FormField>
            <FormField htmlFor="email" label="Email" required error={errors.email?.message}>
              <Input
                id="email"
                type="email"
                autoComplete="off"
                placeholder={enterPlaceholder("email")}
                disabled={readOnly || isSubmitting}
                aria-invalid={errors.email ? true : undefined}
                {...register("email")}
              />
            </FormField>
            <FormField
              htmlFor="firstName"
              label="First name"
              required
              error={errors.firstName?.message}
            >
              <Input
                id="firstName"
                autoComplete="off"
                placeholder={enterPlaceholder("first name")}
                disabled={readOnly || isSubmitting}
                aria-invalid={errors.firstName ? true : undefined}
                {...register("firstName")}
              />
            </FormField>
            <FormField
              htmlFor="lastName"
              label="Last name"
              required
              error={errors.lastName?.message}
            >
              <Input
                id="lastName"
                autoComplete="off"
                placeholder={enterPlaceholder("last name")}
                disabled={readOnly || isSubmitting}
                aria-invalid={errors.lastName ? true : undefined}
                {...register("lastName")}
              />
            </FormField>
            <FormField htmlFor="phone" label="Phone" error={errors.phone?.message}>
              <Input
                id="phone"
                autoComplete="off"
                placeholder={enterPlaceholder("phone number")}
                inputMode="numeric"
                maxLength={PHONE_DIGIT_COUNT}
                disabled={readOnly || isSubmitting}
                aria-invalid={errors.phone ? true : undefined}
                {...register("phone", phoneRegisterOptions)}
              />
            </FormField>
            <FormField htmlFor="joinDate" label="Join date" error={errors.joinDate?.message}>
              <Controller
                control={control}
                name="joinDate"
                render={({ field }) => (
                  <DateInput
                    id="joinDate"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    disabled={readOnly || isSubmitting}
                    aria-invalid={errors.joinDate ? true : undefined}
                  />
                )}
              />
            </FormField>
          </FormSection>

          <FormSection title="Assignment">
            <FormField
              htmlFor="branchPublicId"
              label="Branches"
              required
              error={errors.branchPublicId?.message}
              hint="Tick every branch this person works in. They switch between them in the header."
            >
              <Controller
                name="branchPublicId"
                control={control}
                render={({ field }) => (
                  <Controller
                    name="extraBranchPublicIds"
                    control={control}
                    render={({ field: extra }) => {
                      const chosen = [field.value, ...(extra.value ?? [])].filter(Boolean);
                      /** The first branch stays the user's own; the rest are the additional ones. */
                      const toggle = (id: string, on: boolean) => {
                        const next = on ? [...chosen, id] : chosen.filter((x) => x !== id);
                        setValue("branchPublicId", next[0] ?? "", { shouldDirty: true });
                        setValue("extraBranchPublicIds", next.slice(1), { shouldDirty: true });
                      };
                      return (
                        <div
                          id="branchPublicId"
                          role="group"
                          aria-label="Branches"
                          className="border-input max-h-40 space-y-1 overflow-y-auto rounded-sm border p-2"
                        >
                          {branchOptions.map((branch) => (
                            <label key={branch.publicId} className="flex cursor-pointer items-center gap-2 text-sm">
                              <Checkbox
                                checked={chosen.includes(branch.publicId)}
                                disabled={readOnly || isSubmitting || branch.locked}
                                onCheckedChange={(on) => toggle(branch.publicId, on === true)}
                              />
                              {branch.name}
                            </label>
                          ))}
                        </div>
                      );
                    }}
                  />
                )}
              />
            </FormField>
            <FormField
              htmlFor="rolePublicId"
              label="Role"
              required
              error={errors.rolePublicId?.message}
            >
              <Controller
                name="rolePublicId"
                control={control}
                render={({ field }) => {
                  const selected = roleOptions.find((role) => role.publicId === field.value);
                  return (
                    <Select
                      key={field.value || "role-empty"}
                      value={field.value || undefined}
                      onValueChange={field.onChange}
                      disabled={readOnly || isSubmitting}
                    >
                      <SelectTrigger
                        id="rolePublicId"
                        aria-invalid={errors.rolePublicId ? true : undefined}
                      >
                        <SelectValue placeholder={selectPlaceholder("role")}>
                          {selected ? selected.name : null}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {roleOptions.map((role) => (
                          <SelectItem key={role.publicId} value={role.publicId}>
                            {role.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                }}
              />
            </FormField>
          </FormSection>
        </form>
      )}
    </FormDialog>
  );
}
