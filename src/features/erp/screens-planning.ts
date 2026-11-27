import {
  amount,
  completionPct,
  freeStock,
  netProduction,
  outstandingPo,
  pendingSupply,
  shortage,
} from "./calcs";
import { DOC, calc, date, n, qty, sel, status, txt, month, pick } from "./helpers";
import type { Screen } from "./types";

export const PLANNING_SCREENS: Screen[] = [
  {
    slug: "indents",
    menu: "mrp",
    title: "Customer Indent / Demand Entry",
    description:
      "Customer requirements, typically for three months. One indent may carry many SKU lines. The unit is inherited, so no unit selector appears.",
    tables: [
      {
        label: "Indent Header",
        prefix: "SPD-IND",
        cols: [
          txt("no", "Indent Number", true),
          date("date", "Indent Date", true),
          pick("customer", "Customer", "customers", true),
          date("from", "Demand Period From"),
          date("to", "Demand Period To"),
          txt("po", "Customer Reference / PO"),
          txt("doc", "Supporting Document"),
          status("status", DOC),
        ],
        rows: [],
      },
      {
        label: "SKU Lines",
        cols: [
          txt("no", "Indent Number", true),
          pick("sku", "Product / SKU", "skus", true),
          txt("variant", "Variant / Sub-Variant"),
          txt("dest", "Destination"),
          month("month", "Delivery Month"),
          qty("qty", "Required Quantity", undefined, true),
          pick("uom", "UOM", "uoms"),
          sel("priority", "Customer Priority", ["High", "Medium", "Low"]),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-01: Confirm whether monthly firm requirements always arrive as customer POs or may also be confirmed by an updated indent/forecast.",
    ],
  },
  {
    slug: "monthly-demand",
    menu: "mrp",
    title: "Monthly Demand & Forecast",
    description:
      "Current month firm demand with the three-month rolling forecast. Original quantities are preserved; revisions record who, when and why.",
    tables: [
      {
        label: "Monthly Demand Grid",
        cols: [
          pick("customer", "Customer", "customers", true),
          pick("sku", "SKU / Product", "skus", true),
          month("month", "Planning Month", true),
          qty("original", "Original Demand", "PCS"),
          qty("revised", "Revised Demand", "PCS", true),
          calc("diff", "Difference", (r) => n(r, "revised") - n(r, "original")),
          qty("backlog", "Previous Backlog", "PCS"),
          qty("fg", "Available Finished Goods", "PCS"),
          calc(
            "net",
            "Net Production Requirement",
            (r) => netProduction(n(r, "revised"), n(r, "backlog"), n(r, "fg")),
            "PCS",
          ),
          txt("remarks", "Revision Remarks"),
        ],
        rows: [],
      },
      {
        label: "Rolling Forecast",
        cols: [
          pick("sku", "SKU", "skus", true),
          qty("nov", "Nov (Firm)", "PCS"),
          qty("dec", "Dec (Fcst)", "PCS"),
          qty("jan", "Jan (Fcst)", "PCS"),
          qty("feb", "Feb (Fcst)", "PCS"),
          calc("fcstTotal", "Forecast total", (r) => n(r, "dec") + n(r, "jan") + n(r, "feb")),
        ],
        rows: [],
      },
      {
        label: "Revision History",
        readOnly: true,
        cols: [
          pick("sku", "SKU", "skus"),
          qty("original", "Original Qty", "PCS"),
          qty("revised", "Revised Qty", "PCS"),
          calc("diff", "Difference", (r) => n(r, "revised") - n(r, "original")),
          date("date", "Revision Date"),
          txt("by", "Revised By"),
          txt("reason", "Remarks"),
        ],
        rows: [],
      },
    ],
    rules: [
      "Forecast quantities stay distinct from firm demand; a forecast becomes firm only by an explicit user action.",
      "Net Production Requirement = Revised Demand + Previous Backlog - Available FG, never negative.",
    ],
    pending: [
      "OC-02: how shared finished goods are allocated between customers needing the same SKU (shown per row; no automatic split).",
      "OC-03: whether loose-unit adjustments apply to demand, net requirement or weekly production.",
      "OC-04: effect of revisions made after a weekly schedule is confirmed.",
    ],
  },
  {
    slug: "demand-tracking",
    menu: "mrp",
    title: "Demand Tracking & Consolidation",
    description:
      "Demand against confirmed Delivery Challan quantities, with consolidated net requirements for MRP and Production Planning.",
    tables: [
      {
        label: "Customer Demand Tracking",
        readOnly: true,
        cols: [
          pick("customer", "Customer", "customers"),
          pick("sku", "Product / SKU", "skus"),
          month("month", "Month"),
          qty("original", "Original Demand", "PCS"),
          qty("revised", "Revised Demand", "PCS"),
          qty("backlog", "Previous Backlog", "PCS"),
          qty("delivered", "Delivered Quantity", "PCS"),
          calc(
            "pending",
            "Pending Supply",
            (r) => pendingSupply(n(r, "revised"), n(r, "delivered")),
            "PCS",
          ),
          qty("fg", "Available FG", "PCS"),
          calc(
            "net",
            "Net Production Requirement",
            (r) => netProduction(n(r, "revised"), n(r, "backlog"), n(r, "fg")),
            "PCS",
          ),
          calc(
            "pct",
            "Completion %",
            (r) => `${completionPct(n(r, "delivered"), n(r, "revised")).toFixed(1)}%`,
          ),
        ],
        rows: [],
      },
    ],
    pending: [
      "Delivered quantity comes only from confirmed Delivery Challans (Module 11); Dispatch never edits demand.",
    ],
  },
  {
    slug: "mrp-planning",
    menu: "mrp",
    title: "Material Requirement Planning",
    description:
      "Calculation workspace: BOM requirements against usable stock. MRP never changes inventory and never creates a Purchase Order.",
    tables: [
      {
        label: "MRP Header",
        prefix: "SPD-MRP",
        cols: [
          txt("no", "MRP Reference", true),
          date("date", "Planning Date", true),
          month("period", "Planning Month / Period", true),
          txt("plan", "Production Plan Reference"),
          txt("remarks", "Planning Remarks"),
          status("status", DOC),
        ],
        rows: [],
      },
      {
        label: "Material Requirement Grid",
        readOnly: true,
        cols: [
          txt("code", "Material Code"),
          txt("name", "Material Name"),
          txt("type", "Type"),
          qty("required", "Required Qty"),
          txt("uom", "UOM"),
          qty("approved", "Approved Stock"),
          qty("reserved", "Reserved Stock"),
          calc("free", "Free Stock", (r) => freeStock(n(r, "approved"), n(r, "reserved"))),
          qty("hold", "Hold Stock (reference)"),
          qty("pendingPo", "Pending PO Qty"),
          qty("min", "Minimum Stock"),
          qty("cover", "Coverage (months)"),
          qty("lead", "Lead Time (days)"),
          calc("short", "Shortage Qty", (r) =>
            shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved"))),
          ),
        ],
        rows: [],
      },
    ],
    rules: [
      "Hold and Rejected stock never reduce shortages.",
      "Pending PO quantities are shown separately from usable stock until receipt and QC approval.",
    ],
    pending: [
      "OC-01: whether pending PO quantities reduce a new indent or are only displayed.",
      "OC-02: reserved material for the same plan during recalculation.",
      "OC-03: minimum stock vs 1–3 month coverage target.",
      "OC-04: required date from production start or a separate needed-by date.",
      "Proposed: recalculation after plan revision and its effect on submitted Purchase Indents.",
    ],
  },
  {
    slug: "shortage-review",
    menu: "mrp",
    title: "Material Requirement & Shortage Review",
    description:
      "Consolidated requirements, forward coverage and procurement shortage, ready for Purchase Indent preparation.",
    tables: [
      {
        label: "Shortage Review",
        readOnly: true,
        cols: [
          txt("type", "Classification"),
          txt("code", "Material Code"),
          txt("name", "Material"),
          qty("required", "Total Requirement"),
          calc("free", "Free Stock", (r) => freeStock(n(r, "approved"), n(r, "reserved"))),
          calc("short", "Procurement Shortage", (r) =>
            shortage(n(r, "required"), freeStock(n(r, "approved"), n(r, "reserved"))),
          ),
          qty("pendingPo", "Pending Procurement"),
          qty("min", "Minimum Stock"),
          calc("low", "Low-stock", (r) =>
            freeStock(n(r, "approved"), n(r, "reserved")) < n(r, "min") ? "Below minimum" : "OK",
          ),
          qty("lead", "Lead Time (days)"),
        ],
        rows: [],
      },
    ],
  },
  {
    slug: "purchase-indents",
    menu: "purchase",
    title: "Purchase Indent",
    description:
      "Procurement requests prepared from MRP shortages. Material, UOM and shortage populate from MRP, so they are not re-entered.",
    tables: [
      {
        label: "Purchase Indents",
        prefix: "SPD-PI",
        cols: [
          txt("no", "Purchase Indent Number", true),
          date("date", "Indent Date", true),
          txt("mrp", "MRP Reference"),
          date("needed", "Required Material Date"),
          txt("by", "Requested By"),
          pick("material", "Material", "materials", true),
          qty("required", "MRP Required Qty"),
          qty("available", "Available Qty"),
          qty("pendingPo", "Pending PO Qty"),
          calc("suggested", "Suggested Indent Qty", (r) =>
            shortage(n(r, "required"), n(r, "available")),
          ),
          qty("qty", "Indent Quantity", undefined, true),
          status("status", DOC),
        ],
        rows: [],
      },
    ],
    rules: [
      "A Purchase Indent never creates a Purchase Order automatically.",
      "Approval follows the Approval Configuration.",
    ],
    pending: [
      "Module 4 OC-01: whether the indent needs separate approval before quotation review.",
    ],
  },
  {
    slug: "quotations",
    menu: "purchase",
    title: "Supplier Quotation & Review",
    description:
      "Multiple supplier quotations per indent. The comparison displays offers only — no supplier is selected by price.",
    tables: [
      {
        label: "Quotations",
        cols: [
          txt("indent", "Purchase Indent Reference", true),
          pick("supplier", "Supplier", "suppliers", true),
          txt("qno", "Supplier Quotation Number", true),
          date("qdate", "Quotation Date"),
          pick("material", "Material", "materials"),
          qty("qty", "Quoted Quantity", undefined, true),
          qty("rate", "Unit Rate (₹)", "₹", true),
          calc("amount", "Quoted Amount (₹)", (r) => amount(n(r, "qty"), n(r, "rate"))),
          qty("lead", "Lead Time", "days"),
          txt("doc", "Attachment"),
          sel("selected", "Selected for Approval", ["No", "Yes"]),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-02: whether users enter quotations as received, maintain reusable rates, or both.",
      "OC-03: whether one indent can be fulfilled by POs to multiple suppliers.",
    ],
  },
  {
    slug: "purchase-orders",
    menu: "purchase",
    title: "Purchase Order",
    description:
      "Created from an approved indent and quotation. Rates come from the quotation; item and total amounts are calculated.",
    tables: [
      {
        label: "PO Lines",
        prefix: "SPD-PO",
        cols: [
          txt("po", "PO Number", true),
          date("date", "PO Date", true),
          txt("indent", "Purchase Indent Reference"),
          pick("supplier", "Supplier", "suppliers", true),
          txt("quote", "Quotation Reference"),
          pick("material", "Material", "materials", true),
          pick("uom", "UOM", "uoms"),
          qty("ordered", "Ordered Quantity", undefined, true),
          qty("rate", "Unit Rate (₹)", "₹", true),
          calc("amount", "Amount (₹)", (r) => amount(n(r, "ordered"), n(r, "rate"))),
          date("expected", "Expected Delivery Date"),
          status("status", DOC),
        ],
        rows: [],
      },
    ],
    pending: [
      "Tax and other commercial charges are not established and are not calculated.",
      "OC-04: whether quotation approval also authorises PO release.",
      "Proposed: PO amendments (delivery date / quantity) are not included until the client approves.",
    ],
  },
  {
    slug: "po-tracking",
    menu: "purchase",
    title: "Purchase Order Tracking",
    description:
      "Ordered, received and outstanding quantities from related GRNs. A tracking workspace, not a dashboard.",
    tables: [
      {
        label: "PO Tracking",
        readOnly: true,
        cols: [
          txt("po", "PO Number"),
          pick("supplier", "Supplier", "suppliers"),
          txt("material", "Material"),
          qty("ordered", "Ordered"),
          qty("received", "Received (GRNs)"),
          calc("out", "Outstanding", (r) => outstandingPo(n(r, "ordered"), n(r, "received"))),
          date("expected", "Expected Delivery"),
        ],
        rows: [],
      },
    ],
    pending: [
      "OC-05: whether QC-rejected quantities reopen the outstanding PO requirement or are handled by a replacement/return process.",
      "OC-06: whether only a debit-note reference or a non-financial document is needed.",
    ],
  },
];
