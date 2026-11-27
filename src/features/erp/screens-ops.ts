import {
  completionPct,
  downtimeMinutes,
  formatDuration,
  freeStock,
  hoursSince,
  netProduction,
  outstandingPo,
  pendingReturn,
  pendingSupply,
  shortage,
  stockShortToMinimum,
} from "./calcs";
import { calc, date, dt, n, qty, sel, status, txt, month, pick } from "./helpers";
import type { Row, Screen } from "./types";

export const OPS_SCREENS: Screen[] = [
  {
    slug: "rdc",
    menu: "delivery",
    title: "Returnable Delivery Challan",
    description:
      "Materials sent to a subcontractor for coding, sleeving or coating. Distinct from the customer Delivery Challan; sent material is no longer available for unrelated issue.",
    tables: [
      {
        label: "RDC",
        prefix: "SPD-RDC",
        cols: [
          txt("rdc", "RDC Number", true),
          date("date", "RDC Date", true),
          pick("sub", "Subcontractor", "suppliers", true),
          sel("activity", "Job-Work Activity", ["Coding", "Sleeving", "Coating"], true),
          pick("material", "Material", "materials", true),
          txt("processed", "Expected Processed Item"),
          qty("sent", "Quantity Sent", undefined, true),
          date("expected", "Expected Return Date"),
          txt("wo", "Work Order Reference"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-01: final list of externally performed activities.",
      "OC-02: separate item codes and expected output quantity for each input.",
      "OC-07: whether a committed return date is recorded.",
      "OC-08: RDC print format and statutory details.",
    ],
  },
  {
    slug: "job-work-inward",
    menu: "delivery",
    title: "Job-Work Material Inward",
    description:
      "Processed material returned against an RDC, in several lots if needed. Shortages and rejections stay separate from accepted stock.",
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
          calc("pending", "Pending Quantity", (r) =>
            pendingReturn(n(r, "sent"), n(r, "prev") + n(r, "received")),
          ),
          txt("reason", "Difference Reason"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-04: whether every receipt needs Incoming QC.",
      "OC-05: permissible processing loss and shortage authorisation.",
      "OC-06: effect of partial returns, rejections and accepted loss on RDC closure.",
      "Pending-quantity subtraction applies only to like-for-like units; transformed items need a confirmed conversion.",
    ],
  },
  {
    slug: "subcontract-tracking",
    menu: "delivery",
    title: "Subcontracting Material Tracking",
    description:
      "Subcontractor-wise material currently outside the unit and the outstanding return.",
    tables: [
      {
        label: "Tracking",
        readOnly: true,
        cols: [
          txt("rdc", "RDC Number"),
          txt("sub", "Subcontractor"),
          txt("activity", "Activity"),
          txt("material", "Original Material"),
          txt("processed", "Processed Item"),
          qty("sent", "Quantity Sent"),
          qty("returned", "Quantity Returned"),
          qty("rejected", "Rejected / Short"),
          calc("pending", "Pending Quantity", (r) => pendingReturn(n(r, "sent"), n(r, "returned"))),
          calc(
            "pct",
            "Return Completion",
            (r) => `${completionPct(n(r, "returned"), n(r, "sent")).toFixed(1)}%`,
          ),
          date("expected", "Expected Return"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "preventive-maintenance",
    menu: "maintenance",
    title: "Preventive Maintenance",
    description:
      "Plan and record routine maintenance for registered machines. Completed work feeds machine maintenance history.",
    tables: [
      {
        label: "Preventive Maintenance",
        prefix: "SPD-PM",
        cols: [
          txt("no", "Maintenance Number", true),
          pick("machine", "Machine", "machines", true),
          date("planned", "Planned Date", true),
          txt("activity", "Maintenance Activity", true),
          txt("assigned", "Assigned User"),
          date("done", "Completion Date"),
          txt("work", "Work Performed"),
          calc("state", "State", (r) =>
            r.done ? "Completed" : String(r.planned) < "2026-11-04" ? "Overdue" : "Scheduled",
          ),
          txt("spares", "Spare Parts Used"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-01: recurrence rules — calendar, operating-hours or both.",
      "OC-02/03: who creates, performs and closes maintenance and breakdown records.",
      "Proposed: upcoming/overdue view depends on the confirmed procedure.",
    ],
  },
  {
    slug: "breakdowns",
    menu: "maintenance",
    title: "Machine Breakdown & Maintenance Log",
    description:
      "Breakdowns with start and end timestamps. Downtime is calculated from full date-times, including across midnight.",
    tables: [
      {
        label: "Breakdowns",
        prefix: "SPD-BD",
        cols: [
          txt("no", "Breakdown Number", true),
          pick("machine", "Machine", "machines", true),
          txt("wo", "Work Order Reference"),
          txt("operator", "Operator"),
          dt("start", "Downtime Start"),
          dt("end", "Downtime End"),
          calc("down", "Total Downtime", (r) =>
            formatDuration(downtimeMinutes(String(r.start), String(r.end))),
          ),
          txt("reason", "Breakdown Reason", true),
          txt("action", "Maintenance Action"),
          txt("spares", "Spare Parts Used"),
        ],
        rows: [],
      },
    ],
    rules: [
      "Production Planning handles any schedule revision; breakdowns never silently change a locked schedule.",
    ],
  },
  {
    slug: "utility-log",
    menu: "maintenance",
    title: "Utility Activity Log",
    description:
      "One workspace for RO regeneration, DI cartridge replacement and air-compressor running hours. Readings are manual.",
    tables: [
      {
        label: "Utility Log",
        prefix: "SPD-UT",
        cols: [
          txt("no", "Activity Reference", true),
          pick("equipment", "Utility Equipment", "machines"),
          sel(
            "type",
            "Activity Type",
            ["RO Regeneration", "DI Cartridge Replacement", "Compressor Reading"],
            true,
          ),
          date("date", "Activity Date", true),
          txt("details", "Activity Details"),
          qty("reading", "Meter Reading (hrs)"),
          qty("prev", "Previous Reading"),
          calc("since", "Hours Since Previous", (r) =>
            r.type === "Compressor Reading" ? hoursSince(n(r, "reading"), n(r, "prev")) : "—",
          ),
          txt("by", "Recorded By"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-06: readings captured during regeneration.",
      "OC-07: DI replacement tracked by date, hours, water quantity or other.",
      "OC-08: cumulative hour-meter value vs manual duration; meter reset handling.",
    ],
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
        cols: [
          txt("part", "Spare Part"),
          qty("min", "Minimum Stock", "PCS"),
          qty("available", "Available", "PCS"),
          calc("short", "Shortage to Minimum", (r) =>
            stockShortToMinimum(n(r, "min"), n(r, "available")),
          ),
          calc("low", "Low-Stock Indicator", (r) =>
            n(r, "available") < n(r, "min") ? "Low" : "OK",
          ),
        ],
        rows: [],
      },
      {
        label: "Maintenance History",
        readOnly: true,
        cols: [
          date("date", "Date"),
          txt("machine", "Machine"),
          sel("type", "Type", ["Preventive", "Breakdown", "Utility"]),
          txt("ref", "Reference"),
          txt("wo", "Work Order"),
          txt("down", "Downtime"),
          txt("spares", "Spare Parts"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-04: whether all critical spares sit in the Item Master and need a separate stock class.",
      "OC-05: on-screen warnings only, or notification delivery too.",
    ],
  },
  {
    slug: "fg-stock",
    menu: "delivery",
    title: "Finished Goods Stock Overview",
    description:
      "QC-released stock only, by SKU and lot with the Product Release Certificate. Receipts come from Module 10 — there is no manual FG receipt here.",
    tables: [
      {
        label: "FG Stock",
        readOnly: true,
        cols: [
          txt("sku", "Product / SKU"),
          txt("lot", "Production Batch / Lot"),
          txt("cert", "Product Release Certificate"),
          date("date", "FG Receipt Date"),
          qty("released", "Released Quantity"),
          qty("dispatched", "Dispatched Quantity"),
          calc("available", "Available Quantity", (r) =>
            Math.max(0, n(r, "released") - n(r, "dispatched")),
          ),
          qty("hold", "Held Quantity"),
          qty("rejected", "Rejected Quantity"),
          txt("location", "Storage Location"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "delivery-challans",
    menu: "delivery",
    title: "Customer Dispatch & Delivery Challan",
    description:
      "Select released FG lots against a customer requirement and confirm the Delivery Challan. Dispatch cannot exceed available released stock; no invoice is produced.",
    tables: [
      {
        label: "Delivery Challans",
        prefix: "SPD-DC",
        cols: [
          txt("no", "DC Number", true),
          date("date", "DC Date", true),
          pick("customer", "Customer", "customers", true),
          txt("po", "Customer Reference / PO"),
          pick("sku", "Product / SKU", "skus", true),
          txt("lot", "Production Batch / Lot", true),
          txt("cert", "Product Release Reference"),
          qty("required", "Required Quantity"),
          qty("prev", "Previously Delivered"),
          calc("pending", "Pending Quantity", (r) => pendingSupply(n(r, "required"), n(r, "prev"))),
          qty("available", "Available FG Quantity"),
          qty("dispatch", "Dispatch Quantity", "PCS", true),
          calc("check", "Check", (r) =>
            n(r, "dispatch") > n(r, "available") ? "Exceeds available FG" : "OK",
          ),
          txt("address", "Delivery Address"),
          status("status", ["Draft", "Confirmed"]),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-01: FG deducted on DC confirmation or on goods leaving the unit.",
      "OC-03: user-controlled lot selection vs FIFO/FEFO.",
      "OC-04: DC print fields and statutory transport information.",
      "OC-05: cartons only or loose units too.",
      "OC-06: cancelled DCs / dispatch reversal.",
      "OC-07: mapping a DC to one monthly demand when the SKU has several periods.",
      "Proposed: vehicle / transporter / driver fields.",
    ],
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
        cols: [
          txt("customer", "Customer"),
          txt("sku", "Product / SKU"),
          month("month", "Delivery Period"),
          qty("revised", "Applicable Demand"),
          qty("delivered", "Delivered (confirmed DCs)"),
          calc("pending", "Pending", (r) => pendingSupply(n(r, "revised"), n(r, "delivered"))),
          calc(
            "pct",
            "Completion",
            (r) => `${completionPct(n(r, "delivered"), n(r, "revised")).toFixed(1)}%`,
          ),
          qty("fg", "Available FG"),
        ],
        rows: [],
      },
    ],
  },
  // ---- Reports ----
  {
    slug: "reports-demand",
    menu: "reports",
    title: "Customer Demand & Delivery Reports",
    description:
      "Confirmed and derived views over Customer Demand and Delivery Challans. Demand and backlog are never editable from reports.",
    tables: [
      {
        label: "Demand Tracking",
        readOnly: true,
        cols: [
          txt("customer", "Customer"),
          txt("sku", "SKU"),
          qty("original", "Original"),
          qty("revised", "Revised"),
          qty("delivered", "Delivered"),
          calc("pending", "Pending Supply", (r) =>
            pendingSupply(n(r, "revised"), n(r, "delivered")),
          ),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Delivery Progress",
        readOnly: true,
        cols: [
          txt("customer", "Customer"),
          txt("sku", "SKU"),
          qty("revised", "Demand"),
          qty("delivered", "Confirmed DC Qty"),
          calc(
            "pct",
            "Completion %",
            (r) => `${completionPct(n(r, "delivered"), n(r, "revised")).toFixed(1)}%`,
          ),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Customer Backlog",
        readOnly: true,
        cols: [
          txt("customer", "Customer"),
          txt("sku", "SKU"),
          month("month", "Month"),
          calc("backlog", "Outstanding", (r) => pendingSupply(n(r, "revised"), n(r, "delivered"))),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-production",
    menu: "reports",
    title: "Production Reports",
    description:
      "Planned vs actual by stage. Bulk KG and filled/packed PCS are never added into one total.",
    tables: [
      {
        label: "Plan vs Actual",
        readOnly: true,
        cols: [
          txt("sku", "SKU"),
          txt("stage", "Completion measure"),
          qty("planned", "Planned"),
          qty("actual", "Actual"),
          calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Monthly Progress",
        readOnly: true,
        cols: [
          txt("sku", "SKU"),
          month("month", "Month"),
          qty("planned", "Monthly Plan"),
          qty("actual", "Actual to date"),
          calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))),
          calc(
            "pct",
            "Completion",
            (r) => `${completionPct(n(r, "actual"), n(r, "planned")).toFixed(1)}%`,
          ),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Weekly Progress",
        readOnly: true,
        cols: [
          txt("week", "Week"),
          txt("sku", "SKU"),
          qty("planned", "Weekly Plan"),
          qty("actual", "Actual"),
          calc("rem", "Remaining", (r) => Math.max(0, n(r, "planned") - n(r, "actual"))),
          txt("state", "Schedule State"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Daily Progress",
        readOnly: true,
        cols: [
          date("date", "Date"),
          txt("wo", "Work Order"),
          txt("sku", "SKU"),
          qty("planned", "Planned"),
          qty("actual", "Actual"),
          calc("var", "Variance", (r) => n(r, "actual") - n(r, "planned")),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Machine / Shift",
        readOnly: true,
        cols: [
          txt("machine", "Machine"),
          txt("wo", "Work Order"),
          qty("output", "Output"),
          txt("time", "Recorded time"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
    pending: ["OC-04: which production stage defines overall completion."],
  },
  {
    slug: "reports-procurement",
    menu: "reports",
    title: "MRP & Procurement Reports",
    description:
      "Material requirement, shortage and PO tracking built from MRP and purchase transactions.",
    tables: [
      {
        label: "Material Requirement",
        readOnly: true,
        cols: [
          txt("name", "Material"),
          qty("required", "Required"),
          calc("free", "Free Stock", (r) => freeStock(n(r, "approved"), n(r, "reserved"))),
          calc("short", "Shortage", (r) =>
            shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved"))),
          ),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Supplier Receipts",
        readOnly: true,
        cols: [
          txt("supplier", "Supplier"),
          txt("po", "PO"),
          qty("ordered", "Ordered"),
          qty("received", "Received"),
          calc("out", "Outstanding", (r) => outstandingPo(n(r, "ordered"), n(r, "received"))),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "PO Tracking",
        readOnly: true,
        cols: [
          txt("po", "PO"),
          txt("supplier", "Supplier"),
          qty("ordered", "Ordered"),
          qty("received", "Received"),
          calc("out", "Outstanding", (r) => outstandingPo(n(r, "ordered"), n(r, "received"))),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-inventory",
    menu: "reports",
    title: "Inventory Reports",
    description:
      "Material stock, movement, planning and month-end reports. Available, reserved, held and rejected are shown separately.",
    tables: [
      {
        label: "Material Stock",
        readOnly: true,
        cols: [
          txt("cls", "Class"),
          txt("name", "Material"),
          qty("hold", "Hold"),
          qty("approved", "Approved"),
          qty("rejected", "Rejected"),
          qty("reserved", "Reserved"),
          calc("free", "Free", (r) => freeStock(n(r, "approved"), n(r, "reserved"))),
        ],
        rows: [],
      },
      {
        label: "Finished Goods Stock",
        readOnly: true,
        cols: [
          txt("sku", "SKU"),
          txt("lot", "Lot"),
          qty("released", "Released"),
          qty("dispatched", "Dispatched"),
          calc("available", "Available", (r) => Math.max(0, n(r, "released") - n(r, "dispatched"))),
          qty("hold", "Held"),
          qty("rejected", "Rejected"),
        ],
        rows: [],
      },
      {
        label: "Material Consumption",
        readOnly: true,
        cols: [
          txt("wo", "Work Order"),
          txt("material", "Material"),
          qty("issued", "Issued"),
          qty("consumed", "Consumed"),
          calc("balance", "Unconsumed", (r) => n(r, "issued") - n(r, "consumed")),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Rejections & Wastage",
        readOnly: true,
        cols: [
          txt("source", "Source"),
          txt("material", "Material / Product"),
          qty("rejected", "Rejected"),
          qty("loss", "Process Loss"),
          txt("reason", "Reason"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
      {
        label: "Low Stock",
        readOnly: true,
        cols: [
          txt("name", "Material"),
          qty("min", "Minimum"),
          calc("free", "Free", (r) => freeStock(n(r, "approved"), n(r, "reserved"))),
          calc("short", "Shortage to minimum", (r) =>
            stockShortToMinimum(n(r, "min"), freeStock(n(r, "approved"), n(r, "reserved"))),
          ),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-quality",
    menu: "reports",
    title: "Quality Control Reports",
    description: "Inspection history by stage. Quality decisions are not editable from here.",
    tables: [
      {
        label: "QC Summary",
        readOnly: true,
        cols: [
          txt("stage", "Stage"),
          txt("ref", "Reference"),
          qty("inspected", "Inspected"),
          qty("approved", "Approved"),
          qty("hold", "Hold"),
          qty("rejected", "Rejected"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-subcontracting",
    menu: "reports",
    title: "Subcontracting Reports",
    description:
      "RDC register and pending subcontractor material, kept distinct from customer dispatch.",
    tables: [
      {
        label: "Pending Material",
        readOnly: true,
        cols: [
          txt("rdc", "RDC"),
          txt("sub", "Subcontractor"),
          qty("sent", "Sent"),
          qty("returned", "Returned"),
          calc("pending", "Pending", (r) => pendingReturn(n(r, "sent"), n(r, "returned"))),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-maintenance",
    menu: "reports",
    title: "Maintenance Reports",
    description: "Simple operational views — not a maintenance analytics application.",
    tables: [
      {
        label: "Breakdown & Downtime",
        readOnly: true,
        cols: [
          txt("machine", "Machine"),
          dt("start", "Start"),
          dt("end", "End"),
          calc("down", "Downtime", (r) =>
            formatDuration(downtimeMinutes(String(r.start), String(r.end))),
          ),
          txt("reason", "Reason"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "reports-summary",
    menu: "reports",
    title: "Management Operational Summary",
    description:
      "One-line operational view across modules. Every figure is derived from transactions; nothing is editable here.",
    tables: [
      {
        label: "Summary",
        readOnly: true,
        cols: [
          txt("area", "Area"),
          txt("measure", "Measure"),
          qty("value", "Value"),
          txt("unit", "Unit"),
          txt("class", "Classification"),
        ],
        rows: [],
      },
    ],
    pending: ["Financial values and exports are not included until confirmed."],
  },
];

/** Used by the Management Overview so its figures match the tracking screens exactly. */
/** Dashboard figures from the demand, MRP and stock tables (saved rows when available). */
export function overviewFigures(data: { demand: readonly Row[]; mrp: readonly Row[]; stock: readonly Row[] },) {
  const demand = data.demand.reduce((a, r) => a + n(r, "revised"), 0);
  const delivered = data.demand.reduce((a, r) => a + n(r, "delivered"), 0);
  const net = data.demand.reduce((a, r) => a + netProduction(n(r, "revised"), n(r, "backlog"), n(r, "fg")), 0);
  const shortages = data.mrp.filter((r) => shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved"))) > 0);
  const lowStock = data.stock.filter((r) => freeStock(n(r, "approved"), n(r, "reserved")) < n(r, "min"));
  return {
    demand,
    delivered,
    pending: pendingSupply(demand, delivered),
    pct: completionPct(delivered, demand),
    net,
    shortages,
    lowStock,
  };
}
