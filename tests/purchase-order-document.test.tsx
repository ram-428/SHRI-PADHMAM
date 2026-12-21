import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PurchaseOrderDocument } from "@/features/purchase-orders/components/purchase-order-document";
import type { PoDocumentData, PoParty } from "@/features/purchase-orders/definitions";

const party = (name: string): PoParty => ({
  key: name,
  name,
  address: "SIPCOT",
  city: "Hosur",
  state: "Tamil Nadu",
  pin: "635126",
  country: "India",
  gst: "33AAA",
  phone: "04344",
  email: "",
});

const order: PoDocumentData = {
  no: "PDY-PO-26-00001",
  date: "2026-12-21",
  status: "Issued",
  issuer: party("Shri Padhmam Mfg"),
  supplier: party("Demo Supplier"),
  billTo: party("Shri Padhmam Mfg - PDY-Thavalakuppam"),
  shipTo: party("Shri Padhmam Mfg - PDY-Thavalakuppam"),
  lines: [
    {
      item: "ITM0001",
      name: "Liquitint Red",
      sap: "413438",
      uom: "KG",
      qty: 10,
      rate: 25.5,
      delivery: "2026-12-28",
      specs: [{ characteristic: "Appearance", standard: "Clear red liquid" }],
    },
    { item: "ITM0001", name: "Liquitint Red", sap: "413438", uom: "KG", qty: 4, rate: 25.5, delivery: "2027-01-05", specs: [{ characteristic: "Appearance", standard: "Clear red liquid" }] },
  ],
  total: 357,
  terms: [{ title: "GST", text: "18%" }],
  specification: "As per Standard\nShelf life 12 months",
  despatchMode: "Thru courier service",
  deliveryNote: "",
  contact: { name: "Ravi", email: "ravi@shripadhmam.com", phone: "9876543210" },
};

describe("purchase order document", () => {
  it("prints the header, SAP code, specifications and despatch schedule", () => {
    const { container } = render(<PurchaseOrderDocument order={order} />);
    const header = container.querySelector("header")!;
    expect(header.textContent).toContain("Shri Padhmam Mfg");
    expect(header.textContent).not.toContain("Thavalakuppam");
    expect(header.textContent).toContain("ravi@shripadhmam.com");
    expect(header.textContent).toContain("9876543210");
    expect(header.textContent).toContain("21-Dec-2026");

    const headings = Array.from(container.querySelectorAll("thead th")).map((h) => h.textContent);
    expect(headings.slice(0, 8)).toEqual([
      "S.No.", "SAP Code", "Item Name", "UOM", "Quantity", "Unit Price", "Amount", "Currency",
    ]);
    const firstRow = Array.from(container.querySelectorAll("tbody tr")[0]!.querySelectorAll("td")).map((c) => c.textContent);
    expect(firstRow.slice(0, 3)).toEqual(["1", "413438", "Liquitint Red"]);

    const text = container.textContent!;
    // Specification details once per item, and the schedule once per line, as entered.
    expect(text).toContain("Clear red liquid");
    expect(text.match(/Clear red liquid/g)).toHaveLength(1);
    expect(text).toContain("Despatch Schedule");
    expect(text).toContain("28-Dec-2026");
    expect(text).toContain("05-Jan-2027");
    expect(text).not.toContain("Delivery Schedule");
  });
});
