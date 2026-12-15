/** Why an address is suppressed. Matches suppression_reason_code. */
export enum SuppressionReason {
  /** The email address doesn't exist. Applies to every tenant. */
  BOUNCE = 'BOUNCE',
  /** The person marked the tenant's email as spam. Applies to that tenant. */
  COMPLAINT = 'COMPLAINT',
  /** Suppressed by the tenant. */
  MANUAL = 'MANUAL',
}
