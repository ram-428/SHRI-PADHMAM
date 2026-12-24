import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RoleFormDialog } from "@/features/roles/components/role-form-dialog";
import type { RoleDetail } from "@/types/role";

vi.mock("@/features/roles/actions", () => ({ createRoleAction: vi.fn(), updateRoleAction: vi.fn() }));

afterEach(cleanup);

const detail = {
  publicId: "rol_1",
  name: "Store Keeper",
  slug: "store_keeper",
  description: "Handles stock",
  status: "ACTIVE",
} as unknown as RoleDetail;

describe("role details view", () => {
  it("shows the values as plain text, without input boxes", () => {
    render(<RoleFormDialog open mode="view" detail={detail} onOpenChange={vi.fn()} onSuccess={vi.fn()} />);
    expect(screen.getByText("Store Keeper")).toBeTruthy();
    expect(screen.getByText("store_keeper")).toBeTruthy();
    expect(screen.getByText("Handles stock")).toBeTruthy();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  });
});
