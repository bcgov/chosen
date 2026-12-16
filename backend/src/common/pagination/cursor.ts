import { BadRequestException } from '@nestjs/common'
import type { ProblemBody } from '../problem/problem.filter'

/**
 * Cursors are opaque to callers: base64url JSON naming the last item of the previous page.
 * Each list decides what that is, such as a unique, ordered column. They aren't signed,
 * because a forged one can only start a page somewhere else in the caller's own data.
 */
export function encodeCursor(after: string): string {
  return Buffer.from(JSON.stringify({ after })).toString('base64url')
}

/** The `after` value from a cursor, or `undefined` for the first page. A bad cursor is `400`. */
export function decodeCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    const after = (parsed as { after?: unknown } | null)?.after
    if (typeof after === 'string' && after.length > 0) return after
  } catch {
    // Falls through to the 400 below.
  }
  const body: ProblemBody = {
    detail: "The cursor isn't valid. Pass back a nextCursor exactly as it was returned.",
    errors: [{ field: 'cursor', message: 'must be a nextCursor from a previous page' }],
  }
  throw new BadRequestException(body)
}

/**
 * Turns `limit + 1` rows into a page: the extra row only shows there's another page, so it's
 * dropped and the cursor points after the last row kept.
 */
export function toPage<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => string,
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  const hasMore = rows.length > limit && last !== undefined
  return { items, nextCursor: hasMore ? encodeCursor(cursorOf(last)) : null }
}
