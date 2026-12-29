"use client";

import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { FormActions } from "@/components/forms/form-actions";
import { FormField } from "@/components/forms/form-field";
import { NAV_ICONS } from "@/components/layout/nav-icons";
import { useCan } from "@/components/providers/permissions-provider";
import { ActionIcons } from "@/components/tables/action-icons";
import { DataTable, type DataTableColumn } from "@/components/tables/data-table";
import { FilterBar, FilterSelect } from "@/components/tables/filter-bar";
import { Pagination } from "@/components/tables/pagination";
import { SearchInput } from "@/components/tables/search-input";
import { SortableColumnHeader } from "@/components/tables/sortable-column-header";
import { Can } from "@/components/shared/can";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROLE_PERMISSION_MESSAGES, UNSAVED_CHANGES_PROMPT } from "@/constants/messages";
import type { NavIconName } from "@/constants/navigation";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import {
  ALL_PERMISSION_KEYS,
  groupedPermissionCatalog,
  PERMISSION_GROUPS,
  PERMISSIONS,
  buildPermissionKey,
  type PermissionGroupId,
  type PermissionModule,
  type PermissionModuleDefinition,
} from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { RECORD_STATUS_OPTIONS } from "@/constants/status";
import { saveRolePermissionsAction } from "@/features/role-permissions/actions";
import { createRoleAction, deleteRoleAction } from "@/features/roles/actions";
import {
  MATRIX_DISPLAY_COLUMNS,
  catalogKeysForModule,
  catalogKeysForModules,
  grantStateFor,
  keysEqual,
  matrixColumnActions,
  matrixColumnLabel,
  setAllGranted,
  setGroupGranted,
  setModuleGranted,
  toggleKeys,
  toKeySet,
} from "@/lib/permission-matrix";
import { normalizeSlug } from "@/lib/normalize";
import { cn } from "@/lib/utils";
import { useTableParams } from "@/hooks/use-table-params";
import type { PaginationMeta } from "@/types/pagination";
import type { PermissionMatrixData } from "@/types/role-permissions";
import type { RoleListItem } from "@/types/role";
import { EMPTY_VALUE_PLACEHOLDER, formatDate } from "@/utils/format";

const GROUP_ICONS: Readonly<Record<PermissionGroupId, NavIconName>> = {
  dashboard: "dashboard",
  administration: "administration",
  // Customers permission module temporarily hidden
  // customer_management: "customer-management",
  masters: "masters",
  customer_indent: "customer-management",
  purchase: "purchase",
  delivery_challan: "delivery",
  settings: "settings",
};

/** Modules not listed here (the individual masters) use the Masters icon. */
const MODULE_ICONS: Readonly<Partial<Record<PermissionModule, NavIconName>>> = {
  dashboard: "dashboard",
  users: "users",
  roles: "roles",
  role_permissions: "permissions",
  branches: "branches",
  // Customers permission module temporarily hidden
  // customers: "customers",
  customer_indent: "customer-management",
  purchase_order: "purchase",
  goods_receipt: "purchase",
  grn_qc: "purchase",
  stock_register: "purchase",
  settings: "general-settings",
  company: "company-details",
  profile: "profile",
  security: "security",
  audit_logs: "audit-logs",
};

interface RolePermissionsWorkspaceProps {
  readonly matrix: PermissionMatrixData;
  readonly mode?: "create" | "edit";
}

const NEW_ROLE = "new";

function roleHref(publicId: string): string {
  return `${ROUTES.ROLE_PERMISSIONS}?${TABLE_QUERY_KEYS.ROLE}=${encodeURIComponent(publicId)}`;
}

export function RolePermissionsList({
  items,
  meta,
  isFiltered,
  actorRolePublicId,
}: {
  readonly items: readonly RoleListItem[];
  readonly meta: PaginationMeta;
  readonly isFiltered: boolean;
  readonly actorRolePublicId: string;
}) {
  const router = useRouter();
  const { isPending } = useTableParams();
  const canEdit = useCan(PERMISSIONS.ROLE_PERMISSIONS.EDIT);
  const canDelete = useCan(PERMISSIONS.ROLES.DELETE);
  const [pendingDelete, setPendingDelete] = useState<RoleListItem | null>(null);
  const columns = useMemo<DataTableColumn<RoleListItem>[]>(
    () => [
      {
        id: "name",
        header: <SortableColumnHeader field="name" label="Name" />,
        cell: (row) => (
          <span className="font-medium">
            {row.name}
            {row.isSuperAdmin ? (
              <Badge variant="info" className="ml-2">
                Super Admin
              </Badge>
            ) : row.isSystem ? (
              <Badge variant="neutral" className="ml-2">
                System
              </Badge>
            ) : null}
            {row.publicId === actorRolePublicId ? (
              <Badge variant="outline" className="ml-2">
                You
              </Badge>
            ) : null}
          </span>
        ),
      },
      {
        id: "slug",
        header: <SortableColumnHeader field="slug" label="Slug" />,
        cell: (row) => <span className="text-muted-foreground font-mono text-xs">{row.slug}</span>,
        hideBelowMd: true,
      },
      {
        id: "status",
        header: <SortableColumnHeader field="status" label="Status" />,
        cell: (row) => <StatusBadge status={row.status} />,
      },
      {
        id: "users",
        header: "Users",
        align: "right",
        hideBelowMd: true,
        cell: (row) => row.userCount,
      },
      {
        id: "permissions",
        header: "Permissions",
        align: "right",
        hideBelowMd: true,
        cell: (row) => (row.isSuperAdmin ? EMPTY_VALUE_PLACEHOLDER : row.permissionCount),
      },
      {
        id: "createdAt",
        header: <SortableColumnHeader field="createdAt" label="Created" />,
        cell: (row) => formatDate(row.createdAt),
        hideBelowMd: true,
      },
      {
        id: "actions",
        header: "Actions",
        align: "right",
        cell: (row) => {
          const open = () => router.push(roleHref(row.publicId));
          if (row.isSuperAdmin) {
            return <ActionIcons label={row.name} onView={open} />;
          }
          const isOwn = row.publicId === actorRolePublicId;
          const removable = canDelete && !isOwn && !row.isSystem;
          return (
            <ActionIcons
              label={row.name}
              onView={open}
              onEdit={canEdit ? open : undefined}
              onDelete={
                canDelete
                  ? () => {
                      if (!removable) {
                        toast.error("This role cannot be deleted.");
                        return;
                      }
                      setPendingDelete(row);
                    }
                  : undefined
              }
            />
          );
        },
      },
    ],
    [actorRolePublicId, canDelete, canEdit, router],
  );

  return (
    <>
      <PageHeader title="Role Permissions" description="Choose a role, then edit what that role can do." />
      <Card className={cn(isPending && "opacity-70")}>
        <FilterBar hasActiveFilters={isFiltered}>
          <SearchInput placeholder="Search name or slug" label="Search roles" />
          <FilterSelect
            paramKey={TABLE_QUERY_KEYS.STATUS}
            label="Status"
            options={RECORD_STATUS_OPTIONS}
            allLabel="All statuses"
          />
          <div className={cn("flex flex-wrap items-center gap-2", !isFiltered && "sm:ml-auto")}>
            <Can permission={[PERMISSIONS.ROLES.CREATE, PERMISSIONS.ROLE_PERMISSIONS.EDIT]}>
              <Button type="button" size="sm" onClick={() => router.push(roleHref(NEW_ROLE))}>
                <PlusIcon />
                Add permission
              </Button>
            </Can>
          </div>
        </FilterBar>
        <DataTable
          columns={columns}
          rows={items}
          startIndex={(meta.page - 1) * meta.pageSize}
          getRowId={(row) => row.publicId}
          isFiltered={isFiltered}
          caption="Role permissions"
        />
        {items.length > 0 || meta.totalItems > 0 ? <Pagination meta={meta} /> : null}
      </Card>
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={pendingDelete ? `Delete ${pendingDelete.name}?` : ""}
        description="This role will be removed permanently. Assigned permission grants will be deleted with it. Users must be reassigned first."
        confirmLabel="Delete role"
        variant="destructive"
        onConfirm={async () => {
          if (!pendingDelete) return;
          const result = await deleteRoleAction({ publicId: pendingDelete.publicId });
          if (!result.success) {
            toast.error(result.message);
            return;
          }
          toast.success(result.message);
          setPendingDelete(null);
          router.refresh();
        }}
      />
    </>
  );
}

function switchChecked(state: ReturnType<typeof grantStateFor>): boolean {
  return state === "all" || state === "some";
}

function switchPartial(state: ReturnType<typeof grantStateFor>): boolean {
  return state === "some";
}

export function RolePermissionsWorkspace({ matrix, mode = "edit" }: RolePermissionsWorkspaceProps) {
  const router = useRouter();
  const canEdit = useCan(PERMISSIONS.ROLE_PERMISSIONS.EDIT);
  const creating = mode === "create";
  const { selected, grantedKeys, readOnly } = matrix;
  const interactive = creating ? canEdit : canEdit && !readOnly;

  const [draftKeys, setDraftKeys] = useState<string[]>(() => [...grantedKeys]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingRolePublicId, setPendingRolePublicId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<PermissionGroupId>>(
    () => new Set([PERMISSION_GROUPS.ADMINISTRATION]),
  );
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  const isDirty = creating ? name.trim() !== "" || draftKeys.length > 0 : !keysEqual(draftKeys, grantedKeys);
  const keySet = useMemo(() => toKeySet(draftKeys), [draftKeys]);
  const globalState = grantStateFor(keySet, ALL_PERMISSION_KEYS);
  const groups = groupedPermissionCatalog();
  const disabled = !interactive || isSubmitting;

  useEffect(() => {
    if (!isDirty) {
      return;
    }

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  if (!creating && !selected) {
    return (
      <Card>
        <EmptyState
          title="No roles to configure"
          description="Create a role before granting permissions."
          className="px-5 pb-5"
        />
      </Card>
    );
  }

  function toggleGroupOpen(groupId: PermissionGroupId) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  function goTo(publicId: string | null) {
    router.push(publicId && publicId !== "list" ? roleHref(publicId) : ROUTES.ROLE_PERMISSIONS);
  }

  function requestLeave() {
    if (isDirty) {
      setPendingRolePublicId("list");
      return;
    }
    goTo("list");
  }

  function openRole(publicId: string) {
    if (publicId === selected?.publicId) {
      return;
    }
    if (isDirty) {
      setPendingRolePublicId(publicId);
      return;
    }
    goTo(publicId);
  }

  async function onSave() {
    if (creating) {
      const roleName = name.trim();
      const slug = normalizeSlug(roleName);
      if (!roleName || !slug) {
        setNameError("Role name is required.");
        return;
      }
      setNameError(null);
      setIsSubmitting(true);
      const created = await createRoleAction({ name: roleName, slug, description: "" });
      if (!created.success) {
        const nameIssue = created.errors.find((error) => error.field === "name" || error.field === "slug");
        setNameError(nameIssue?.message ?? null);
        setIsSubmitting(false);
        toast.error(created.message);
        return;
      }
      const saved = await saveRolePermissionsAction({
        rolePublicId: created.data.publicId,
        keys: draftKeys,
      });
      setIsSubmitting(false);
      if (!saved.success) {
        toast.error(saved.message);
        router.push(roleHref(created.data.publicId));
        router.refresh();
        return;
      }
      toast.success(created.message);
      router.push(roleHref(created.data.publicId));
      router.refresh();
      return;
    }

    if (!selected || !interactive) {
      return;
    }

    setIsSubmitting(true);
    const result = await saveRolePermissionsAction({
      rolePublicId: selected.publicId,
      keys: draftKeys,
    });
    setIsSubmitting(false);

    if (!result.success) {
      toast.error(result.message);
      return;
    }

    setDraftKeys([...result.data.grantedKeys]);
    toast.success(result.message);
    router.refresh();
  }

  const unassignedRoles = matrix.roles.filter((role) => !role.isSuperAdmin && role.permissionCount === 0);

  return (
    <>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-foreground min-w-0 truncate text-[1.625rem] font-semibold tracking-tight">
            {creating ? name.trim() || "Add permission" : selected?.name}
          </h1>
          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={requestLeave} disabled={isSubmitting}>
            Back to list
          </Button>
        </div>
        <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
          Grant actions for this role. Write covers both create and edit.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="lg:sticky lg:top-4">
          <CardHeader>
            <p className="text-sm font-semibold">Roles</p>
            <CardDescription>Roles from the role master with no permissions yet.</CardDescription>
          </CardHeader>
          <div className="px-5 pb-5">
            <Select
              value={unassignedRoles.some((role) => role.publicId === selected?.publicId) ? selected?.publicId : undefined}
              onValueChange={openRole}
              disabled={isSubmitting || unassignedRoles.length === 0}
            >
              <SelectTrigger id="unassigned-role" aria-label="Roles without permissions">
                <SelectValue
                  placeholder={unassignedRoles.length === 0 ? "No roles without permissions" : "Select a role"}
                />
              </SelectTrigger>
              {unassignedRoles.length > 0 ? (
                <SelectContent>
                  {unassignedRoles.map((role) => (
                    <SelectItem key={role.publicId} value={role.publicId}>
                      {role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              ) : null}
            </Select>
          </div>
        </Card>
        <Card className="min-w-0">
          {creating ? (
            <div className="border-b px-5 py-4 sm:px-6">
              <FormField htmlFor="role-name" label="Name" required error={nameError ?? undefined}>
                <Input
                  id="role-name"
                  autoComplete="off"
                  placeholder="Enter the role name"
                  value={name}
                  disabled={isSubmitting}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setNameError(null);
                  }}
                />
              </FormField>
            </div>
          ) : null}
          <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardDescription>
              {draftKeys.length} of {ALL_PERMISSION_KEYS.length} permissions granted
            </CardDescription>
            {interactive ? (
              <div className="flex items-center gap-2.5">
                <PermissionToggle
                  id="role-permission-select-all"
                  label="Select all permissions"
                  checked={switchChecked(globalState)}
                  partial={switchPartial(globalState)}
                  disabled={isSubmitting}
                  onCheckedChange={(granted) => setDraftKeys(setAllGranted(granted))}
                />
                <Label htmlFor="role-permission-select-all" className="font-normal">
                  Select all
                </Label>
              </div>
            ) : null}
          </CardHeader>

          <TableContainer>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 min-w-52">Module</TableHead>
                  <TableHead className="w-16 text-center">All</TableHead>
                  {MATRIX_DISPLAY_COLUMNS.map((action) => (
                    <TableHead key={action} className="w-28 text-center">
                      {matrixColumnLabel(action)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.map((group) => {
                  const nested = group.modules.length > 1;
                  const open = !nested || openGroups.has(group.groupId);
                  const groupKeys = catalogKeysForModules(group.modules);
                  const groupState = grantStateFor(keySet, groupKeys);
                  const granted = groupKeys.filter((key) => keySet.has(key)).length;
                  const GroupIcon = NAV_ICONS[GROUP_ICONS[group.groupId]];
                  const panelId = `permission-submodules-${group.groupId}`;

                  return (
                    <Fragment key={group.groupId}>
                      {nested ? (
                        <TableRow className="hover:bg-muted/60 bg-muted/50">
                          <TableCell className="bg-muted/50 sticky left-0 z-10">
                            {open ? (
                              <span
                                aria-hidden="true"
                                className="bg-border pointer-events-none absolute top-[calc(50%+0.875rem)] bottom-0 left-[3.5rem] w-px"
                              />
                            ) : null}
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-controls={panelId}
                              onClick={() => toggleGroupOpen(group.groupId)}
                              className="flex w-full items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <ChevronDownIcon
                                className={cn(
                                  "text-muted-foreground size-4 shrink-0 transition-transform duration-200",
                                  open ? "rotate-0" : "-rotate-90",
                                )}
                                aria-hidden="true"
                              />
                              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-md">
                                <GroupIcon className="size-3.5" aria-hidden="true" />
                              </span>
                              <span className="min-w-0">
                                <span className="block font-semibold">{group.label}</span>
                                <span className="text-muted-foreground text-xs">
                                  {granted} of {groupKeys.length} granted · {group.modules.length}{" "}
                                  sub-modules
                                </span>
                              </span>
                            </button>
                          </TableCell>
                          <TableCell className="text-center">
                            <PermissionToggle
                              id={`group-all-${group.groupId}`}
                              label={`Grant all ${group.label} permissions`}
                              checked={switchChecked(groupState)}
                              partial={switchPartial(groupState)}
                              disabled={disabled}
                              onCheckedChange={(grantedNext) =>
                                setDraftKeys((current) =>
                                  setGroupGranted(current, group.modules, grantedNext),
                                )
                              }
                            />
                          </TableCell>
                          {MATRIX_DISPLAY_COLUMNS.map((action) => {
                            const keys = group.modules.flatMap((definition) =>
                              matrixColumnActions(definition, action).map((item) =>
                                buildPermissionKey(definition.module, item),
                              ),
                            );
                            if (keys.length === 0) {
                              return <TableCell key={action} />;
                            }
                            const state = grantStateFor(keySet, keys);
                            return (
                              <TableCell key={action} className="text-center">
                                <PermissionToggle
                                  id={`group-${group.groupId}-${action}`}
                                  label={`Grant ${group.label} ${matrixColumnLabel(action)}`}
                                  checked={switchChecked(state)}
                                  partial={switchPartial(state)}
                                  disabled={disabled}
                                  onCheckedChange={() =>
                                    setDraftKeys((current) => toggleKeys(current, keys, state !== "all"))
                                  }
                                />
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ) : null}
                      {open
                        ? group.modules.map((definition, index) => (
                            <ModuleRow
                              key={definition.module}
                              rowId={index === 0 && nested ? panelId : undefined}
                              definition={definition}
                              nested={nested}
                              isLast={index === group.modules.length - 1}
                              draftKeys={keySet}
                              disabled={disabled}
                              onToggle={(keys, grantedNext) =>
                                setDraftKeys((current) => toggleKeys(current, keys, grantedNext))
                              }
                              onToggleModule={(grantedNext) =>
                                setDraftKeys((current) =>
                                  setModuleGranted(current, definition, grantedNext),
                                )
                              }
                            />
                          ))
                        : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          {interactive ? (
            <CardFooter className="justify-end">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void onSave();
                }}
              >
                <FormActions
                  isSubmitting={isSubmitting}
                  disableSubmit={!isDirty}
                  onCancel={() => {
                    setDraftKeys([...grantedKeys]);
                    if (!creating) return;
                    setName("");
                    setNameError(null);
                  }}
                  cancelLabel="Discard"
                  submitLabel={creating ? "Add permission" : "Save permissions"}
                />
              </form>
            </CardFooter>
          ) : (
            <CardFooter>
              <p className="text-muted-foreground text-sm">{ROLE_PERMISSION_MESSAGES.SUPER_ADMIN_LOCKED}</p>
            </CardFooter>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={pendingRolePublicId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingRolePublicId(null);
          }
        }}
        title="Unsaved changes"
        description={UNSAVED_CHANGES_PROMPT}
        confirmLabel="Leave"
        cancelLabel="Stay"
        onConfirm={() => {
          goTo(pendingRolePublicId);
        }}
      />
    </>
  );
}

function ModuleRow({
  rowId,
  definition,
  nested,
  isLast,
  draftKeys,
  disabled,
  onToggle,
  onToggleModule,
}: {
  readonly rowId?: string;
  readonly definition: PermissionModuleDefinition;
  readonly nested: boolean;
  readonly isLast: boolean;
  readonly draftKeys: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onToggle: (keys: readonly string[], granted: boolean) => void;
  readonly onToggleModule: (granted: boolean) => void;
}) {
  const moduleKeys = catalogKeysForModule(definition);
  const moduleState = grantStateFor(draftKeys, moduleKeys);
  const ModuleIcon = NAV_ICONS[MODULE_ICONS[definition.module] ?? "masters"];

  return (
    <TableRow id={rowId}>
      <TableCell className="bg-card sticky left-0 z-10">
        {nested ? (
          <>
            <span
              aria-hidden="true"
              className={cn(
                "bg-border pointer-events-none absolute top-0 left-[3.5rem] w-px",
                isLast ? "h-1/2" : "bottom-0",
              )}
            />
            <span
              aria-hidden="true"
              className="bg-border pointer-events-none absolute top-1/2 left-[3.5rem] h-px w-7 -translate-y-1/2"
            />
          </>
        ) : null}
        <div
          className={cn(
            "flex items-center gap-2.5",
            nested ? "pl-[4.25rem]" : "",
          )}
        >
          {!nested ? <span className="size-4 shrink-0" aria-hidden="true" /> : null}
          <span
            className={cn(
              "bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-md",
              nested ? "size-6" : "size-7",
            )}
          >
            <ModuleIcon className={nested ? "size-3" : "size-3.5"} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className={cn(nested ? "text-foreground/90 text-[13px] font-normal" : "font-semibold")}>
              {definition.label}
            </p>
          </div>
        </div>
      </TableCell>
      <TableCell className="text-center">
        <PermissionToggle
          id={`module-all-${definition.module}`}
          label={`Grant all ${definition.label} permissions`}
          checked={switchChecked(moduleState)}
          partial={switchPartial(moduleState)}
          disabled={disabled}
          onCheckedChange={onToggleModule}
        />
      </TableCell>
      {MATRIX_DISPLAY_COLUMNS.map((action) => {
        const actions = matrixColumnActions(definition, action);
        if (actions.length === 0) {
          return <TableCell key={action} className="text-center" />;
        }
        const keys = actions.map((item) => buildPermissionKey(definition.module, item));
        const state = grantStateFor(draftKeys, keys);
        return (
          <TableCell key={action} className="text-center">
            <PermissionToggle
              id={keys.join("-")}
              label={`${definition.label} ${matrixColumnLabel(action)}`}
              checked={switchChecked(state)}
              partial={switchPartial(state)}
              disabled={disabled}
              onCheckedChange={() => onToggle(keys, state !== "all")}
            />
          </TableCell>
        );
      })}
    </TableRow>
  );
}

function PermissionToggle({
  id,
  label,
  checked,
  partial = false,
  disabled,
  onCheckedChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly partial?: boolean;
  readonly disabled: boolean;
  readonly onCheckedChange: (granted: boolean) => void;
}) {
  return (
    <div className="flex justify-center">
      <Switch
        id={id}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className={cn(
          "h-5 w-9 shadow-none",
          "[&_[data-slot=switch-thumb]]:size-4",
          "[&[data-state=checked]_[data-slot=switch-thumb]]:translate-x-[1.05rem]",
          partial && "data-[state=checked]:bg-primary",
        )}
      />
    </div>
  );
}
