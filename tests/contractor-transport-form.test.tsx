import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ContractorForm, type ContractorInitial } from "@/features/delivery-challan/components/contractor-form";
import type { ContractorContext } from "@/features/delivery-challan/definitions";

const save = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/delivery-challan/actions", () => ({ saveContractorDcAction: (i: unknown) => save(i) }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  save.mockReset();
});

const context: ContractorContext = {
  contractors: [],
  indentMaterials: {},
  outputs: [],
  indents: [],
  transports: [
    { id: "TRN0001", active: true, transporter: "Sri Balaji Transport", truck: "TN 22 AB 4567", driver: "Kumar", mobile: "9000000002" },
    { id: "TRN0002", active: true, transporter: "National Road", truck: "KA 01 XY 9999", driver: "Mohan", mobile: "9000000004" },
    { id: "TRN0003", active: false, transporter: "Closed Carrier", truck: "TN 01 AA 0001", driver: "Old", mobile: "9000000005" },
  ],
};

const select = () => screen.getByRole("combobox", { name: "Transporter Name" }) as HTMLSelectElement;
const truck = () => screen.getByRole("textbox", { name: "Truck No." }) as HTMLInputElement;

const initial = (over: Partial<ContractorInitial> = {}): ContractorInitial => ({
  publicId: "rdc_1", version: "v", no: "HO-RDC-26-00001", date: "2026-12-28", dueDate: "2026-12-30", contractorId: "",
  indentNo: "", workOrder: "", purpose: "Job work", operation: "Moulding", wastage: 0, transporterId: "",
  transporter: "", truck: "", remarks: "", instructions: "", lines: [], outputItem: "", expected: 0, ...over,
});

describe("contractor returnable DC transporter", () => {
  it("lists the Transporter Master and updates the truck when the transporter changes", () => {
    render(<ContractorForm context={context} initial={null} today="2026-12-29" />);
    expect([...select().options].map((o) => o.textContent)).toEqual(["Select transporter", "Sri Balaji Transport", "National Road"]);
    expect(truck().value).toBe("");
    expect(truck().readOnly).toBe(true);

    fireEvent.change(select(), { target: { value: "TRN0001" } });
    expect(truck().value).toBe("TN 22 AB 4567");
    fireEvent.change(select(), { target: { value: "TRN0002" } });
    expect(truck().value).toBe("KA 01 XY 9999");
    fireEvent.change(select(), { target: { value: "" } });
    expect(truck().value).toBe("");
  });

  it("shows the transporter of a challan being edited, from the master or as it was saved", () => {
    const { unmount } = render(
      <ContractorForm context={context} today="2026-12-29" initial={initial({ transporterId: "TRN0002", transporter: "National Road", truck: "KA 01 XY 9999" })} />,
    );
    expect(select().value).toBe("TRN0002");
    expect(truck().value).toBe("KA 01 XY 9999");
    unmount();

    render(<ContractorForm context={context} today="2026-12-29" initial={initial({ transporter: "Old Typed Carrier", truck: "OLD 1" })} />);
    expect(select().value).toBe("__saved");
    expect(truck().value).toBe("OLD 1");
    expect([...select().options].map((o) => o.textContent)).toContain("Old Typed Carrier");
  });
});
