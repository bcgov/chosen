import { UnprocessableEntityException } from '@nestjs/common'
import type { FilterField } from '../topics/entities/filter-field.entity'
import { checkFilters, mergeFilters } from './filters'

const field = (overrides: Partial<FilterField>): FilterField =>
  ({ allowMultiple: true, required: false, allowedValues: null, ...overrides }) as FilterField

const fields = [
  field({ name: 'region', allowedValues: ['victoria', 'nanaimo', 'kamloops'], required: true }),
  field({ name: 'highway', allowMultiple: false }),
]

function messagesOf(run: () => unknown): string[] {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(UnprocessableEntityException)
    const body = (error as UnprocessableEntityException).getResponse() as {
      errors: { message: string }[]
    }
    return body.errors.map((e) => e.message)
  }
  throw new Error('expected a 422')
}

describe('checkFilters', () => {
  it('accepts values that fit, dropping duplicates and empty lists', () => {
    expect(
      checkFilters(fields, { region: ['victoria', 'victoria', 'nanaimo'], highway: [] }),
    ).toEqual({
      region: ['victoria', 'nanaimo'],
    })
  })

  it('refuses a field the topic does not have', () => {
    expect(
      messagesOf(() => checkFilters(fields, { region: ['victoria'], district: ['x'] })),
    ).toEqual(["the topic doesn't have a filter field named district"])
  })

  it('refuses a value that is not allowed', () => {
    expect(messagesOf(() => checkFilters(fields, { region: ['squamish'] }))).toEqual([
      "squamish isn't an allowed value for region",
    ])
  })

  it('refuses more than one value where only one is allowed', () => {
    expect(
      messagesOf(() => checkFilters(fields, { region: ['victoria'], highway: ['1', '19'] })),
    ).toEqual(['highway takes one value'])
  })

  it('refuses a required field left empty, whether left out or sent empty', () => {
    expect(messagesOf(() => checkFilters(fields, {}))).toEqual(['region needs at least one value'])
    expect(messagesOf(() => checkFilters(fields, { region: [] }))).toEqual([
      'region needs at least one value',
    ])
  })
})

describe('mergeFilters', () => {
  it('keeps fields left out and replaces those sent', () => {
    expect(mergeFilters({ region: ['victoria'], highway: ['1'] }, { highway: [] })).toEqual({
      region: ['victoria'],
      highway: [],
    })
  })
})
