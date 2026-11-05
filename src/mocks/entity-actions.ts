import { toCsv } from "@/utils/csv";

/** Export result for the mock actions: a real CSV built from the sample rows. */
export function mockExport(
  name: string,
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
) {
  return {
    csv: toCsv(headers, rows),
    filename: `${name}-${new Date().toISOString().slice(0, 10)}.csv`,
    rowCount: rows.length,
    truncated: false,
  };
}
