export interface AuditTrailRow {
  id: string;
  /** ISO timestamp. */
  at: string;
  action: string;
  /** Module the record belongs to, e.g. "Goods Receipt". */
  module: string;
  reference: string;
  summary: string;
  by: string;
}
