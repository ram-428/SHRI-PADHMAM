import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UserFormDialog } from "@/features/users/components/user-form-dialog";
import type { UserDetail } from "@/types/user";

vi.mock("@/features/users/actions", () => ({ createUserAction: vi.fn(), updateUserAction: vi.fn() }));

afterEach(cleanup);

const detail = {
  publicId: "usr_1",
  employeeCode: "EMP0001",
  firstName: "Asha",
  lastName: "Kumar",
  email: "asha@example.com",
  phone: "9876543210",
  joinDate: "2026-04-05T00:00:00.000Z",
  status: "ACTIVE",
  lastLoginAt: null,
  createdAt: "2026-04-05T00:00:00.000Z",
  branch: { publicId: "brn_1", code: "HO", name: "Head Office", status: "ACTIVE" },
  branches: [{ publicId: "brn_1", code: "HO", name: "Head Office", status: "ACTIVE" }],
  role: { publicId: "rol_1", slug: "employee", name: "Employee", isSuperAdmin: false, status: "ACTIVE" },
} as unknown as UserDetail;

describe("user details view", () => {
  it("shows the values as plain text, without input boxes", () => {
    render(
      <UserFormDialog open mode="view" detail={detail} branches={[]} roles={[]} onOpenChange={vi.fn()} onSuccess={vi.fn()} />,
    );
    expect(screen.getByText("EMP0001")).toBeTruthy();
    expect(screen.getByText("asha@example.com")).toBeTruthy();
    expect(screen.getByText("Head Office")).toBeTruthy();
    expect(screen.getByText("Employee")).toBeTruthy();
    expect(screen.getByText("05-04-2026")).toBeTruthy();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
  });
});
