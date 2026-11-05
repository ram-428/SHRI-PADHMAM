import { MOCK_BRANCHES } from "@/mocks/data";

import { ACTIVE, long, status, txt } from "./helpers";
import type { Screen } from "./types";

/** Administration screens built on the shared table screen. Not listed under an ERP menu. */
export const ADMIN_SCREENS: Screen[] = [
  {
    slug: "branches",
    menu: "masters",
    title: "Branches",
    description: "Manage the organisation's branches, offices, factories and warehouses.",
    tables: [
      {
        label: "Branch",
        global: true,
        cols: [
          txt("code", "Code", true),
          txt("name", "Branch Name", true),
          long("address", "Address"),
          txt("gst", "GST Number"),
          txt("phone", "Phone"),
          txt("email", "Email"),
          status("status", ACTIVE),
        ],
        rows: MOCK_BRANCHES.map((b) => ({
          code: b.code,
          name: b.name,
          gst: `33AABCS${String(1000 + b.code.length * 111 + MOCK_BRANCHES.indexOf(b) * 7).padStart(4, "0")}F1Z5`,
          phone: b.phone ?? "",
          email: b.email ?? "",
          address: [b.addressLine1, b.addressLine2, b.city, b.state, b.postalCode].filter(Boolean).join(", "),
          status: b.status === "ACTIVE" ? "Active" : "Inactive",
        })),
      },
    ],
  },
];
