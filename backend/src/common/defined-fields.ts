/**
 * The fields a caller actually sent. class-transformer leaves a DTO field the caller left out as
 * `undefined`, so assigning a whole DTO to an entity would blank fields nobody meant to change.
 * `null` is kept: it's how a caller clears a nullable field.
 */
export function definedFields<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>
}
