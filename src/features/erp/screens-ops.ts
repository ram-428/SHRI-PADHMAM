import { completionPct, downtimeMinutes, formatDuration, freeStock, hoursSince, netProduction, outstandingPo, pendingReturn, pendingSupply, shortage, stockShortToMinimum } from "./calcs";
import { CUSTOMERS, ITEMS, MACHINES, SKUS, SUPPLIERS, calc, date, dt, n, qty, sel, status, txt } from "./helpers";
import { DEMAND_ROWS, MRP_ROWS, PO_ROWS } from "./screens-planning";
import { FG_ROWS, STOCK_ROWS } from "./screens-stock";
import type { Screen } from "./types";

const RDC_ROWS = [
  { rdc: "SPD-RDC-0004", date: "2026-11-01", sub: "SUP-003 Kaveri Polymers", activity: "Coding", material: "PM-008 Plain Sleeve", processed: "PM-009 Coded Sleeve", sent: 10000, returned: 6500, rejected: 100, expected: "2026-11-08" },
  { rdc: "SPD-RDC-0005", date: "2026-11-03", sub: "SUP-002 Bharat Packaging", activity: "Sleeving", material: "PM-006 Bottle 500 ML", processed: "Sleeved Container", sent: 4000, returned: 0, rejected: 0, expected: "2026-11-10" },
];

export const OPS_SCREENS: Screen[] = [
  {
    slug: "rdc",
    menu: "subcontracting",
    title: "Returnable Delivery Challan",
    description: "Materials sent to a subcontractor for coding, sleeving or coating. Distinct from the customer Delivery Challan; sent material is no longer available for unrelated issue.",
    tables: [
      {
        label: "RDC",
        prefix: "SPD-RDC",
        cols: [
          txt("rdc", "RDC Number", true),
          date("date", "RDC Date", true),
          sel("sub", "Subcontractor", SUPPLIERS, true),
          sel("activity", "Job-Work Activity", ["Coding", "Sleeving", "Coating"], true),
          sel("material", "Material", ITEMS, true),
          txt("processed", "Expected Processed Item"),
          qty("sent", "Quantity Sent", undefined, true),
          date("expected", "Expected Return Date"),
          txt("wo", "Work Order Reference"),
        ],
        rows: RDC_ROWS.map((r) => ({ rdc: r.rdc, date: r.date, sub: r.sub, activity: r.activity, material: r.material, processed: r.processed, sent: r.sent, expected: r.expected, wo: "SPD-WO-001" })),
      },
    ],
    pending: ["OC-01: final list of externally performed activities.", "OC-02: separate item codes and expected output quantity for each input.", "OC-07: whether a committed return date is recorded.", "OC-08: RDC print format and statutory details."],
  },
  {
    slug: "job-work-inward",
    menu: "subcontracting",
    title: "Job-Work Material Inward",
    description: "Processed material returned against an RDC, in several lots if needed. Shortages and rejections stay separate from accepted stock.",
    tables: [
      {
        label: "Inward",
        prefix: "SPD-JWI",
        cols: [
          txt("no", "Inward Number", true),
          date("date", "Inward Date", true),
          txt("rdc", "Original RDC", true),
          txt("processed", "Processed Item"),
          qty("sent", "Quantity Sent"),
          qty("prev", "Previously Returned"),
          qty("received", "Current Received Quantity", undefined, true),
          qty("accepted", "Accepted Quantity"),
          qty("rejected", "Rejected Quantity"),
          calc("pending", "Pending Quantity", (r) => pendingReturn(n(r, "sent"), n(r, "prev") + n(r, "received"))),
          txt("reason", "Difference Reason"),
        ],
        rows: [
          { no: "SPD-JWI-001", date: "2026-11-04", rdc: "SPD-RDC-0004", processed: "PM-009 Coded Sleeve", sent: 10000, prev: 0, received: 3500, accepted: 3450, rejected: 50, reason: "Misprint" },
          { no: "SPD-JWI-002", date: "2026-11-05", rdc: "SPD-RDC-0004", processed: "PM-009 Coded Sleeve", sent: 10000, prev: 3500, received: 3000, accepted: 2950, rejected: 50, reason: "Misprint" },
        ],
      },
    ],
    pending: ["OC-04: whether every receipt needs Incoming QC.", "OC-05: permissible processing loss and shortage authorisation.", "OC-06: effect of partial returns, rejections and accepted loss on RDC closure.", "Pending-quantity subtraction applies only to like-for-like units; transformed items need a confirmed conversion."],
  },
  {
    slug: "subcontract-tracking",
    menu: "subcontracting",
    title: "Subcontracting Material Tracking",
    description: "Subcontractor-wise material currently outside the unit and the outstanding return.",
    tables: [
      {
        label: "Tracking",
        readOnly: true,
        cols: [txt("rdc", "RDC Number"), txt("sub", "Subcontractor"), txt("activity", "Activity"), txt("material", "Original Material"), txt("processed", "Processed Item"), qty("sent", "Quantity Sent"), qty("returned", "Quantity Returned"), qty("rejected", "Rejected / Short"), calc("pending", "Pending Quantity", (r) => pendingReturn(n(r, "sent"), n(r, "returned"))), calc("pct", "Return Completion", (r) => `${completionPct(n(r, "returned"), n(r, "sent")).toFixed(1)}%`), date("expected", "Expected Return")],
        rows: RDC_ROWS,
      },
    ],
  },
  {
    slug: "preventive-maintenance",
    menu: "maintenance",
    title: "Preventive Maintenance",
    description: "Plan and record routine maintenance for registered machines. Completed work feeds machine maintenance history.",
    tables: [
      {
        label: "Preventive Maintenance",
        prefix: "SPD-PM",
        cols: [txt("no", "Maintenance Number", true), sel("machine", "Machine", MACHINES, true), date("planned", "Planned Date", true), txt("activity", "Maintenance Activity", true), txt("assigned", "Assigned User"), date("done", "Completion Date"), txt("work", "Work Performed"), calc("state", "State", (r) => (r.done ? "Completed" : String(r.planned) < "2026-11-04" ? "Overdue" : "Scheduled")), txt("spares", "Spare Parts Used")],
        rows: [
          { no: "SPD-PM-001", machine: "MC-001 Blender 1", planned: "2026-11-02", activity: "Gearbox oil change", assigned: "Maint. Tech 1", done: "2026-11-02", work: "Oil changed, seals checked", spares: "Oil seal x1" },
          { no: "SPD-PM-002", machine: "MC-003 Filling Machine A", planned: "2026-11-03", activity: "Nozzle servicing", assigned: "Maint. Tech 2", done: "", work: "", spares: "" },
          { no: "SPD-PM-003", machine: "MC-005 Air Compressor", planned: "2026-11-15", activity: "Filter replacement", assigned: "Maint. Tech 1", done: "", work: "", spares: "" },
        ],
      },
    ],
    pending: ["OC-01: recurrence rules — calendar, operating-hours or both.", "OC-02/03: who creates, performs and closes maintenance and breakdown records.", "Proposed: upcoming/overdue view depends on the confirmed procedure."],
  },
  {
    slug: "breakdowns",
    menu: "maintenance",
    title: "Machine Breakdown & Maintenance Log",
    description: "Breakdowns with start and end timestamps. Downtime is calculated from full date-times, including across midnight.",
    tables: [
      {
        label: "Breakdowns",
        prefix: "SPD-BD",
        cols: [
          txt("no", "Breakdown Number", true),
          sel("machine", "Machine", MACHINES, true),
          txt("wo", "Work Order Reference"),
          txt("operator", "Operator"),
          dt("start", "Downtime Start"),
          dt("end", "Downtime End"),
          calc("down", "Total Downtime", (r) => formatDuration(downtimeMinutes(String(r.start), String(r.end)))),
          txt("reason", "Breakdown Reason", true),
          txt("action", "Maintenance Action"),
          txt("spares", "Spare Parts Used"),
        ],
        rows: [
          { no: "SPD-BD-001", machine: "MC-003 Filling Machine A", wo: "SPD-WO-001", operator: "Operator 1", start: "2026-11-03T10:30", end: "2026-11-03T12:15", reason: "Nozzle blockage", action: "Cleaned and recalibrated", spares: "O-ring x2" },
          { no: "SPD-BD-002", machine: "MC-001 Blender 1", wo: "", operator: "Operator 3", start: "2026-11-04T23:30", end: "2026-11-05T00:30", reason: "Motor overload trip", action: "Reset and inspected", spares: "" },
        ],
      },
    ],
    rules: ["Production Planning handles any schedule revision; breakdowns never silently change a locked schedule."],
  },
  {
    slug: "utility-log",
    menu: "maintenance",
    title: "Utility Activity Log",
    description: "One workspace for RO regeneration, DI cartridge replacement and air-compressor running hours. Readings are manual.",
    tables: [
      {
        label: "Utility Log",
        prefix: "SPD-UT",
        cols: [txt("no", "Activity Reference", true), sel("equipment", "Utility Equipment", MACHINES), sel("type", "Activity Type", ["RO Regeneration", "DI Cartridge Replacement", "Compressor Reading"], true), date("date", "Activity Date", true), txt("details", "Activity Details"), qty("reading", "Meter Reading (hrs)"), qty("prev", "Previous Reading"), calc("since", "Hours Since Previous", (r) => (r.type === "Compressor Reading" ? hoursSince(n(r, "reading"), n(r, "prev")) : "—")), txt("by", "Recorded By")],
        rows: [
          { no: "SPD-UT-001", equipment: "MC-006 RO Water Plant", type: "RO Regeneration", date: "2026-11-01", details: "Full regeneration cycle", reading: 0, prev: 0, by: "Utility Operator" },
          { no: "SPD-UT-002", equipment: "MC-007 DI Water System", type: "DI Cartridge Replacement", date: "2026-10-28", details: "Cartridge x2 replaced", reading: 0, prev: 0, by: "Utility Operator" },
          { no: "SPD-UT-003", equipment: "MC-005 Air Compressor", type: "Compressor Reading", date: "2026-11-04", details: "Morning hour-meter", reading: 4120, prev: 4036, by: "Utility Operator" },
        ],
      },
    ],
    pending: ["OC-06: readings captured during regeneration.", "OC-07: DI replacement tracked by date, hours, water quantity or other.", "OC-08: cumulative hour-meter value vs manual duration; meter reset handling."],
  },
  {
    slug: "maintenance-review",
    menu: "maintenance",
    title: "Maintenance & Spare-Stock Review",
    description: "Maintenance history, downtime and critical spare stock against minimum levels.",
    tables: [
      {
        label: "Critical Spares",
        readOnly: true,
        cols: [txt("part", "Spare Part"), qty("min", "Minimum Stock", "PCS"), qty("available", "Available", "PCS"), calc("short", "Shortage to Minimum", (r) => stockShortToMinimum(n(r, "min"), n(r, "available"))), calc("low", "Low-Stock Indicator", (r) => (n(r, "available") < n(r, "min") ? "Low" : "OK"))],
        rows: [
          { part: "Machine Belt", min: 5, available: 2 },
          { part: "Filter Cartridge", min: 10, available: 12 },
          { part: "Bearing", min: 8, available: 4 },
        ],
      },
      {
        label: "Maintenance History",
        readOnly: true,
        cols: [date("date", "Date"), txt("machine", "Machine"), sel("type", "Type", ["Preventive", "Breakdown", "Utility"]), txt("ref", "Reference"), txt("wo", "Work Order"), txt("down", "Downtime"), txt("spares", "Spare Parts")],
        rows: [
          { date: "2026-11-02", machine: "MC-001 Blender 1", type: "Preventive", ref: "SPD-PM-001", wo: "", down: "—", spares: "Oil seal x1" },
          { date: "2026-11-03", machine: "MC-003 Filling Machine A", type: "Breakdown", ref: "SPD-BD-001", wo: "SPD-WO-001", down: "1h 45m", spares: "O-ring x2" },
          { date: "2026-11-01", machine: "MC-006 RO Water Plant", type: "Utility", ref: "SPD-UT-001", wo: "", down: "—", spares: "" },
        ],
      },
    ],
    pending: ["OC-04: whether all critical spares sit in the Item Master and need a separate stock class.", "OC-05: on-screen warnings only, or notification delivery too."],
  },
  {
    slug: "fg-stock",
    menu: "delivery",
    title: "Finished Goods Stock Overview",
    description: "QC-released stock only, by SKU and lot with the Product Release Certificate. Receipts come from Module 10 — there is no manual FG receipt here.",
    tables: [
      {
        label: "FG Stock",
        readOnly: true,
        cols: [txt("sku", "Product / SKU"), txt("lot", "Production Batch / Lot"), txt("cert", "Product Release Certificate"), date("date", "FG Receipt Date"), qty("released", "Released Quantity"), qty("dispatched", "Dispatched Quantity"), calc("available", "Available Quantity", (r) => Math.max(0, n(r, "released") - n(r, "dispatched"))), qty("hold", "Held Quantity"), qty("rejected", "Rejected Quantity"), txt("location", "Storage Location")],
        rows: FG_ROWS,
      },
    ],
  },
  {
    slug: "delivery-challans",
    menu: "delivery",
    title: "Customer Dispatch & Delivery Challan",
    description: "Select released FG lots against a customer requirement and confirm the Delivery Challan. Dispatch cannot exceed available released stock; no invoice is produced.",
    tables: [
      {
        label: "Delivery Challans",
        prefix: "SPD-DC",
        cols: [
          txt("no", "DC Number", true),
          date("date", "DC Date", true),
          sel("customer", "Customer", CUSTOMERS, true),
          txt("po", "Customer Reference / PO"),
          sel("sku", "Product / SKU", SKUS, true),
          txt("lot", "Production Batch / Lot", true),
          txt("cert", "Product Release Reference"),
          qty("required", "Required Quantity"),
          qty("prev", "Previously Delivered"),
          calc("pending", "Pending Quantity", (r) => pendingSupply(n(r, "required"), n(r, "prev"))),
          qty("available", "Available FG Quantity"),
          qty("dispatch", "Dispatch Quantity", "PCS", true),
          calc("check", "Check", (r) => (n(r, "dispatch") > n(r, "available") ? "Exceeds available FG" : "OK")),
          txt("address", "Delivery Address"),
          status("status", ["Draft", "Confirmed"]),
        ],
        rows: [
          { no: "SPD-DC-0015", date: "2026-11-03", customer: "CUS-001 Lakshmi Retail Pvt Ltd", po: "LRP/PO/4471", sku: "SKU-001 Detergent Powder 25 g Sachet", lot: "BATCH-001-L1", cert: "SPD-PRC-001", required: 10000, prev: 4000, available: 9000, dispatch: 3500, address: "Anna Nagar, Chennai", status: "Confirmed" },
          { no: "SPD-DC-0016", date: "2026-11-04", customer: "CUS-002 Sri Murugan Traders", po: "SMT-2026-88", sku: "SKU-002 Floor Cleaner 500 ML", lot: "BATCH-002-L1", cert: "SPD-PRC-002", required: 5500, prev: 0, available: 3800, dispatch: 3000, address: "Madurai", status: "Confirmed" },
          { no: "SPD-DC-0017", date: "2026-11-04", customer: "CUS-003 Coastal Supermart", po: "", sku: "SKU-003 Floor Cleaner 2 L", lot: "BATCH-003-L1", cert: "SPD-PRC-003", required: 3000, prev: 0, available: 4950, dispatch: 1000, address: "Visakhapatnam", status: "Confirmed" },
        ],
      },
    ],
    pending: ["OC-01: FG deducted on DC confirmation or on goods leaving the unit.", "OC-03: user-controlled lot selection vs FIFO/FEFO.", "OC-04: DC print fields and statutory transport information.", "OC-05: cartons only or loose units too.", "OC-06: cancelled DCs / dispatch reversal.", "OC-07: mapping a DC to one monthly demand when the SKU has several periods.", "Proposed: vehicle / transporter / driver fields."],
  },
  {
    slug: "delivery-tracking",
    menu: "delivery",
    title: "Delivery & Pending Supply Tracking",
    description: "Delivered and pending quantity per customer requirement, from confirmed DCs.",
    tables: [
      {
        label: "Delivery Tracking",
        readOnly: true,
        cols: [txt("customer", "Customer"), txt("sku", "Product / SKU"), txt("month", "Delivery Period"), qty("revised", "Applicable Demand"), qty("delivered", "Delivered (confirmed DCs)"), calc("pending", "Pending", (r) => pendingSupply(n(r, "revised"), n(r, "delivered"))), calc("pct", "Completion", (r) => `${completionPct(n(r, "delivered"), n(r, "revised")).toFixed(1)}%`), qty("fg", "Available FG")],
        rows: DEMAND_ROWS,
      },
    ],
  },
  // ---- Reports ----
  {
    slug: "reports-demand",
    menu: "reports",
    title: "Customer Demand & Delivery Reports",
    description: "Confirmed and derived views over Customer Demand and Delivery Challans. Demand and backlog are never editable from reports.",
    tables: [
      { label: "Demand Tracking", readOnly: true, cols: [txt("customer", "Customer"), txt("sku", "SKU"), qty("original", "Original"), qty("revised", "Revised"), qty("delivered", "Delivered"), calc("pending", "Pending Supply", (r) => pendingSupply(n(r, "revised"), n(r, "delivered"))), txt("class", "Classification")], rows: DEMAND_ROWS.map((r) => ({ ...r, class: "Confirmed" })) },
      { label: "Delivery Progress", readOnly: true, cols: [txt("customer", "Customer"), txt("sku", "SKU"), qty("revised", "Demand"), qty("delivered", "Confirmed DC Qty"), calc("pct", "Completion %", (r) => `${completionPct(n(r, "delivered"), n(r, "revised")).toFixed(1)}%`), txt("class", "Classification")], rows: DEMAND_ROWS.map((r) => ({ ...r, class: "Confirmed" })) },
      { label: "Customer Backlog", readOnly: true, cols: [txt("customer", "Customer"), txt("sku", "SKU"), txt("month", "Month"), calc("backlog", "Outstanding", (r) => pendingSupply(n(r, "revised"), n(r, "delivered"))), txt("class", "Classification")], rows: DEMAND_ROWS.map((r) => ({ ...r, class: "Confirmed" })) },
    ],
  },
  {
    slug: "reports-production",
    menu: "reports",
    title: "Production Reports",
    description: "Planned vs actual by stage. Bulk KG and filled/packed PCS are never added into one total.",
    tables: [
      { label: "Plan vs Actual", readOnly: true, cols: [txt("sku", "SKU"), txt("stage", "Completion measure"), qty("planned", "Planned"), qty("actual", "Actual"), calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))), txt("class", "Classification")], rows: [{ sku: "SKU-002 Floor Cleaner 500 ML", stage: "Bulk manufactured (KG)", planned: 400, actual: 395, class: "Derived" }, { sku: "SKU-002 Floor Cleaner 500 ML", stage: "Filled units (PCS)", planned: 795, actual: 790, class: "Derived" }, { sku: "SKU-002 Floor Cleaner 500 ML", stage: "QC-released FG (PCS)", planned: 795, actual: 780, class: "Derived" }] },
      { label: "Monthly Progress", readOnly: true, cols: [txt("sku", "SKU"), txt("month", "Month"), qty("planned", "Monthly Plan"), qty("actual", "Actual to date"), calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))), calc("pct", "Completion", (r) => `${completionPct(n(r, "actual"), n(r, "planned")).toFixed(1)}%`), txt("class", "Classification")], rows: [{ sku: "SKU-001 Detergent Powder 25 g Sachet", month: "Nov 2026", planned: 10500, actual: 7500, class: "Derived" }, { sku: "SKU-002 Floor Cleaner 500 ML", month: "Nov 2026", planned: 4700, actual: 790, class: "Derived" }, { sku: "SKU-003 Floor Cleaner 2 L", month: "Nov 2026", planned: 0, actual: 0, class: "Derived" }] },
      { label: "Weekly Progress", readOnly: true, cols: [txt("week", "Week"), txt("sku", "SKU"), qty("planned", "Weekly Plan"), qty("actual", "Actual"), calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))), txt("state", "Schedule State"), txt("class", "Classification")], rows: [{ week: "Week 1", sku: "SKU-001 Detergent Powder 25 g Sachet", planned: 5000, actual: 5000, state: "Locked", class: "Derived" }, { week: "Week 2", sku: "SKU-002 Floor Cleaner 500 ML", planned: 2400, actual: 790, state: "Locked", class: "Derived" }, { week: "Week 3", sku: "SKU-001 Detergent Powder 25 g Sachet", planned: 5500, actual: 2500, state: "Draft", class: "Derived" }] },
      { label: "Daily Progress", readOnly: true, cols: [date("date", "Date"), txt("wo", "Work Order"), txt("sku", "SKU"), qty("planned", "Planned"), qty("actual", "Actual"), calc("var", "Variance", (r) => n(r, "actual") - n(r, "planned")), txt("class", "Classification")], rows: [{ date: "2026-11-04", wo: "SPD-WO-001", sku: "SKU-002 Floor Cleaner 500 ML", planned: 800, actual: 790, class: "Derived" }, { date: "2026-11-05", wo: "SPD-WO-002", sku: "SKU-001 Detergent Powder 25 g Sachet", planned: 2500, actual: 2400, class: "Derived" }] },
      { label: "Machine / Shift", readOnly: true, cols: [txt("machine", "Machine"), txt("wo", "Work Order"), qty("output", "Output"), txt("time", "Recorded time"), txt("class", "Classification")], rows: [{ machine: "MC-003 Filling Machine A", wo: "SPD-WO-001", output: 790, time: "11:00 – 17:30", class: "Derived" }] },
    ],
    pending: ["OC-04: which production stage defines overall completion."],
  },
  {
    slug: "reports-procurement",
    menu: "reports",
    title: "MRP & Procurement Reports",
    description: "Material requirement, shortage and PO tracking built from MRP and purchase transactions.",
    tables: [
      { label: "Material Requirement", readOnly: true, cols: [txt("name", "Material"), qty("required", "Required"), calc("free", "Free Stock", (r) => freeStock(n(r, "approved"), n(r, "reserved"))), calc("short", "Shortage", (r) => shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved")))), txt("class", "Classification")], rows: MRP_ROWS.map((r) => ({ ...r, class: "Confirmed" })) },
      { label: "Supplier Receipts", readOnly: true, cols: [txt("supplier", "Supplier"), txt("po", "PO"), qty("ordered", "Ordered"), qty("received", "Received"), calc("out", "Outstanding", (r) => outstandingPo(n(r, "ordered"), n(r, "received"))), txt("class", "Classification")], rows: PO_ROWS.map((r) => ({ ...r, class: "Derived" })) },
      { label: "PO Tracking", readOnly: true, cols: [txt("po", "PO"), txt("supplier", "Supplier"), qty("ordered", "Ordered"), qty("received", "Received"), calc("out", "Outstanding", (r) => outstandingPo(n(r, "ordered"), n(r, "received"))), txt("class", "Classification")], rows: PO_ROWS.map((r) => ({ ...r, class: "Derived" })) },
    ],
  },
  {
    slug: "reports-inventory",
    menu: "reports",
    title: "Inventory Reports",
    description: "Material stock, movement, planning and month-end reports. Available, reserved, held and rejected are shown separately.",
    tables: [
      { label: "Material Stock", readOnly: true, cols: [txt("cls", "Class"), txt("name", "Material"), qty("hold", "Hold"), qty("approved", "Approved"), qty("rejected", "Rejected"), qty("reserved", "Reserved"), calc("free", "Free", (r) => freeStock(n(r, "approved"), n(r, "reserved")))], rows: STOCK_ROWS },
      { label: "Finished Goods Stock", readOnly: true, cols: [txt("sku", "SKU"), txt("lot", "Lot"), qty("released", "Released"), qty("dispatched", "Dispatched"), calc("available", "Available", (r) => Math.max(0, n(r, "released") - n(r, "dispatched"))), qty("hold", "Held"), qty("rejected", "Rejected")], rows: FG_ROWS },
      { label: "Material Consumption", readOnly: true, cols: [txt("wo", "Work Order"), txt("material", "Material"), qty("issued", "Issued"), qty("consumed", "Consumed"), calc("balance", "Unconsumed", (r) => n(r, "issued") - n(r, "consumed")), txt("class", "Classification")], rows: [{ wo: "SPD-WO-001", material: "RM-001 Surfactant Base", issued: 220, consumed: 215, class: "Derived" }, { wo: "SPD-WO-001", material: "PM-006 Bottle 500 ML", issued: 800, consumed: 790, class: "Derived" }, { wo: "SPD-WO-002", material: "RM-002 Soda Ash", issued: 150, consumed: 148, class: "Derived" }] },
      { label: "Rejections & Wastage", readOnly: true, cols: [txt("source", "Source"), txt("material", "Material / Product"), qty("rejected", "Rejected"), qty("loss", "Process Loss"), txt("reason", "Reason"), txt("class", "Classification")], rows: [{ source: "GRN SPD-GRN-0018", material: "RM-001 Surfactant Base", rejected: 20, loss: 0, reason: "Failed incoming QC", class: "Derived" }, { source: "Filling WO-001", material: "SKU-002 Floor Cleaner 500 ML", rejected: 10, loss: 5, reason: "Under-fill", class: "Derived" }, { source: "Job work RDC-0004", material: "PM-009 Coded Sleeve", rejected: 100, loss: 0, reason: "Misprint", class: "Derived" }] },
      { label: "Low Stock", readOnly: true, cols: [txt("name", "Material"), qty("min", "Minimum"), calc("free", "Free", (r) => freeStock(n(r, "approved"), n(r, "reserved"))), calc("short", "Shortage to minimum", (r) => stockShortToMinimum(n(r, "min"), freeStock(n(r, "approved"), n(r, "reserved"))))], rows: STOCK_ROWS },
    ],
  },
  {
    slug: "reports-quality",
    menu: "reports",
    title: "Quality Control Reports",
    description: "Inspection history by stage. Quality decisions are not editable from here.",
    tables: [{ label: "QC Summary", readOnly: true, cols: [txt("stage", "Stage"), txt("ref", "Reference"), qty("inspected", "Inspected"), qty("approved", "Approved"), qty("hold", "Hold"), qty("rejected", "Rejected"), txt("class", "Classification")], rows: [{ stage: "Incoming", ref: "SPD-IQC-0012", inspected: 350, approved: 300, hold: 30, rejected: 20, class: "Derived" }, { stage: "Bulk", ref: "SPD-BQC-001", inspected: 395, approved: 395, hold: 0, rejected: 0, class: "Derived" }, { stage: "Final AQL", ref: "SPD-AQL-001", inspected: 790, approved: 780, hold: 0, rejected: 10, class: "Derived" }] }],
  },
  {
    slug: "reports-subcontracting",
    menu: "reports",
    title: "Subcontracting Reports",
    description: "RDC register and pending subcontractor material, kept distinct from customer dispatch.",
    tables: [{ label: "Pending Material", readOnly: true, cols: [txt("rdc", "RDC"), txt("sub", "Subcontractor"), qty("sent", "Sent"), qty("returned", "Returned"), calc("pending", "Pending", (r) => pendingReturn(n(r, "sent"), n(r, "returned"))), txt("class", "Classification")], rows: RDC_ROWS.map((r) => ({ ...r, class: "Derived" })) }],
  },
  {
    slug: "reports-maintenance",
    menu: "reports",
    title: "Maintenance Reports",
    description: "Simple operational views — not a maintenance analytics application.",
    tables: [{ label: "Breakdown & Downtime", readOnly: true, cols: [txt("machine", "Machine"), dt("start", "Start"), dt("end", "End"), calc("down", "Downtime", (r) => formatDuration(downtimeMinutes(String(r.start), String(r.end)))), txt("reason", "Reason"), txt("class", "Classification")], rows: [{ machine: "MC-003 Filling Machine A", start: "2026-11-03T10:30", end: "2026-11-03T12:15", reason: "Nozzle blockage", class: "Derived" }, { machine: "MC-001 Blender 1", start: "2026-11-04T23:30", end: "2026-11-05T00:30", reason: "Motor overload trip", class: "Derived" }] }],
  },
  {
    slug: "reports-summary",
    menu: "reports",
    title: "Management Operational Summary",
    description: "One-line operational view across modules. Every figure is derived from transactions; nothing is editable here.",
    tables: [
      {
        label: "Summary",
        readOnly: true,
        cols: [txt("area", "Area"), txt("measure", "Measure"), qty("value", "Value"), txt("unit", "Unit"), txt("class", "Classification")],
        rows: [
          { area: "Customer Demand", measure: "Pending customer supply", value: pendingSupply(DEMAND_ROWS.reduce((a, r) => a + r.revised, 0), DEMAND_ROWS.reduce((a, r) => a + r.delivered, 0)), unit: "PCS", class: "Derived" },
          { area: "MRP", measure: "Materials with shortage", value: MRP_ROWS.filter((r) => shortage(r.required, freeStock(r.approved, r.reserved)) > 0).length, unit: "Materials", class: "Derived" },
          { area: "Purchase", measure: "Outstanding PO quantity", value: PO_ROWS.reduce((a, r) => a + outstandingPo(r.ordered, r.received), 0), unit: "Mixed UOM — review per PO", class: "Requires Confirmation" },
          { area: "Inventory", measure: "Materials below minimum", value: STOCK_ROWS.filter((r) => freeStock(r.approved, r.reserved) < r.min).length, unit: "Materials", class: "Derived" },
          { area: "Delivery", measure: "FG available for dispatch", value: FG_ROWS.reduce((a, r) => a + Math.max(0, r.released - r.dispatched), 0), unit: "PCS", class: "Derived" },
          { area: "Subcontracting", measure: "Pending return quantity", value: RDC_ROWS.reduce((a, r) => a + pendingReturn(r.sent, r.returned), 0), unit: "Mixed UOM — review per RDC", class: "Requires Confirmation" },
        ],
      },
    ],
    pending: ["Financial values and exports are not included until confirmed."],
  },
];

/** Used by the Management Overview so its figures match the tracking screens exactly. */
export function overviewFigures() {
  const demand = DEMAND_ROWS.reduce((a, r) => a + r.revised, 0);
  const delivered = DEMAND_ROWS.reduce((a, r) => a + r.delivered, 0);
  const net = DEMAND_ROWS.reduce((a, r) => a + netProduction(r.revised, r.backlog, r.fg), 0);
  const shortages = MRP_ROWS.filter((r) => shortage(r.required, freeStock(r.approved, r.reserved)) > 0);
  const lowStock = STOCK_ROWS.filter((r) => freeStock(r.approved, r.reserved) < r.min);
  return { demand, delivered, pending: pendingSupply(demand, delivered), pct: completionPct(delivered, demand), net, shortages, lowStock };
}
