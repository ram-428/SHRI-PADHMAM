import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { DateInput } from "@/components/ui/date-input";
import { displayToIso, formatDate, formatDateTime, isoToDisplay } from "@/utils/format";

describe("date format DD-MM-YYYY", () => {
  it("shows stored calendar dates as DD-MM-YYYY without any time-zone shift", () => {
    expect(formatDate("2026-12-04")).toBe("04-12-2026");
    expect(formatDate("2026-01-31")).toBe("31-01-2026");
    expect(formatDate("")).toBe("—");
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
    expect(isoToDisplay("2026-12-04")).toBe("04-12-2026");
    expect(isoToDisplay("")).toBe("");
  });

  it("shows timestamps in Indian time as DD-MM-YYYY", () => {
    // 2026-12-04T20:00Z is 05-12-2026 01:30 am in India.
    expect(formatDate("2026-12-04T20:00:00.000Z")).toBe("05-12-2026");
    expect(formatDate(new Date("2026-12-04T05:00:00.000Z"))).toBe("04-12-2026");
    expect(formatDateTime("2026-12-04T20:00:00.000Z")).toMatch(/^05-12-2026, 01:30 am$/i);
    // A zone-less stamp from a form is shown as typed.
    expect(formatDateTime("2026-12-04T15:20")).toBe("04-12-2026, 03:20 pm");
  });

  it("converts typed DD-MM-YYYY to the stored value and rejects impossible dates", () => {
    expect(displayToIso("04-12-2026")).toBe("2026-12-04");
    expect(displayToIso("29-02-2028")).toBe("2028-02-29");
    expect(displayToIso("29-02-2026")).toBe("");
    expect(displayToIso("31-04-2026")).toBe("");
    expect(displayToIso("4-12-2026")).toBe("");
    expect(displayToIso("2026-12-04")).toBe("");
  });
});

describe("DateInput", () => {
  afterEach(cleanup);

  function Harness({ initial = "" }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return (
      <>
        <DateInput value={value} onChange={setValue} aria-label="When" />
        <output data-testid="stored">{value}</output>
      </>
    );
  }
  const box = () => screen.getByLabelText("When") as HTMLInputElement;
  const stored = () => screen.getByTestId("stored").textContent;

  it("shows the stored date as DD-MM-YYYY", () => {
    render(<Harness initial="2026-12-04" />);
    expect(box().value).toBe("04-12-2026");
    expect(box().placeholder).toBe("DD-MM-YYYY");
  });

  it("adds the dashes while typing and stores YYYY-MM-DD once the date is complete", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "04" } });
    expect(box().value).toBe("04");
    fireEvent.change(box(), { target: { value: "041" } });
    expect(box().value).toBe("04-1");
    expect(stored()).toBe("");
    fireEvent.change(box(), { target: { value: "04122026" } });
    expect(box().value).toBe("04-12-2026");
    expect(stored()).toBe("2026-12-04");
    fireEvent.change(box(), { target: { value: "04-12-20269" } }); // extra digits are ignored
    expect(box().value).toBe("04-12-2026");
  });

  it("does not store an impossible date", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "31022026" } });
    expect(box().value).toBe("31-02-2026");
    expect(stored()).toBe("");
    expect(box().getAttribute("aria-invalid")).toBe("true");
  });

  it("can be cleared", () => {
    render(<Harness initial="2026-12-04" />);
    fireEvent.change(box(), { target: { value: "" } });
    expect(box().value).toBe("");
    expect(stored()).toBe("");
  });
});
