import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BranchMenu } from "@/components/layout/branch-menu";
import { useBranchStore } from "@/stores/branch-store";

const refresh = vi.fn();
const selectBranchAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/features/branches/actions", () => ({
  selectBranchAction: (...args: unknown[]) => selectBranchAction(...args),
}));

afterEach(() => {
  cleanup();
  refresh.mockReset();
  selectBranchAction.mockReset();
  useBranchStore.setState({ branch: "", branches: [] });
});

const branches = [
  {
    publicId: "brn_ho",
    code: "HO",
    name: "Head Office",
    city: "Pondicherry",
    active: true,
  },
  {
    publicId: "brn_tn",
    code: "SP2",
    name: "TN Unit",
    city: "Chinnababusamuthiram",
    active: true,
  },
] as const;

describe("branch switch loader", () => {
  it("shows a page loader until the new branch is applied", async () => {
    const user = userEvent.setup();
    let finish: (value: { success: true; data: { publicId: string; name: string } }) => void = () =>
      undefined;
    selectBranchAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    useBranchStore.setState({ branch: "Head Office", branches: ["Head Office", "TN Unit"] });

    const { rerender } = render(<BranchMenu branches={branches} currentPublicId="brn_ho" />);

    await user.click(screen.getByRole("button", { name: "Select branch" }));
    await user.click(screen.getByRole("menuitem", { name: /TN Unit/ }));

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();

    finish({ success: true, data: { publicId: "brn_tn", name: "TN Unit" } });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.getByText("Loading…")).toBeTruthy();

    rerender(<BranchMenu branches={branches} currentPublicId="brn_tn" />);
    await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
  });
});
