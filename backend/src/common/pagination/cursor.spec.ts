import { BadRequestException } from '@nestjs/common'
import { decodeCursor, encodeCursor, toPage } from './cursor'

describe('cursors', () => {
  it('round-trips the value a list pages after', () => {
    expect(decodeCursor(encodeCursor('road-conditions'))).toBe('road-conditions')
  })

  it('means the first page when there is no cursor', () => {
    expect(decodeCursor(undefined)).toBeUndefined()
  })

  it.each([
    ['not base64 JSON', 'not-a-cursor'],
    ['JSON without after', Buffer.from('{"x":1}').toString('base64url')],
    ['an empty after', Buffer.from('{"after":""}').toString('base64url')],
    ['JSON null', Buffer.from('null').toString('base64url')],
  ])('refuses %s with a 400 naming the cursor', (_case, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(BadRequestException)
    try {
      decodeCursor(cursor)
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [{ field: 'cursor' }],
      })
    }
  })

  it('drops the extra row and points the cursor after the last row kept', () => {
    const page = toPage(['a', 'b', 'c'], 2, (row) => row)
    expect(page.items).toEqual(['a', 'b'])
    expect(decodeCursor(page.nextCursor ?? undefined)).toBe('b')
  })

  it('has no cursor on the last page', () => {
    expect(toPage(['a', 'b'], 2, (row) => row)).toEqual({ items: ['a', 'b'], nextCursor: null })
    expect(toPage([], 2, (row: string) => row)).toEqual({ items: [], nextCursor: null })
  })
})
