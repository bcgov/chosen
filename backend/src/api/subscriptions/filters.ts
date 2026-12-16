import { UnprocessableEntityException } from '@nestjs/common'
import type { ValidationOptions } from 'class-validator'
import { registerDecorator } from 'class-validator'
import type { ProblemBody } from '../../common/problem/problem.filter'
import type { FilterField } from '../topics/entities/filter-field.entity'
import { ProblemFieldErrorDto } from '../../common/schemas/problem-field-error.dto'

/** Filter field name to the values chosen. An empty array, or a field left out, matches anything. */
export type Filters = Record<string, string[]>

const MAX_VALUE_LENGTH = 200

/** Checks a request's `filters` is an object of string arrays; what fits the topic is checked later. */
export function IsFilters(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'isFilters',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: `filters must be an object of field names to lists of values, each up to ${MAX_VALUE_LENGTH} characters`,
        ...options,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
          return Object.values(value).every(
            (values) =>
              Array.isArray(values) &&
              values.every(
                (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_VALUE_LENGTH,
              ),
          )
        },
      },
    })
}

/**
 * Checks filters against the topic's fields, and returns them tidied: duplicates dropped, empty
 * lists removed (an empty list means "anything", the same as leaving the field out).
 *
 * Failures are `422`: the request is well-formed, but doesn't fit this topic.
 */
export function checkFilters(fields: FilterField[], filters: Filters): Filters {
  const byName = new Map(fields.map((field) => [field.name, field]))
  const errors: ProblemFieldErrorDto[] = []
  const tidy: Filters = {}

  for (const [name, raw] of Object.entries(filters)) {
    const field = byName.get(name)
    if (!field) {
      errors.push({
        field: `filters.${name}`,
        message: `the topic doesn't have a filter field named ${name}`,
      })
      continue
    }
    const values = [...new Set(raw)]
    errors.push(...valueErrors(field, values))
    if (values.length > 0) tidy[name] = values
  }
  for (const field of fields) {
    if (field.required && !tidy[field.name]) {
      errors.push({
        field: `filters.${field.name}`,
        message: `${field.name} needs at least one value`,
      })
    }
  }

  if (errors.length > 0) {
    const body: ProblemBody = { detail: errors.map((e) => e.message).join('; '), errors }
    throw new UnprocessableEntityException(body)
  }
  return tidy
}

function valueErrors(field: FilterField, values: string[]): ProblemFieldErrorDto[] {
  const errors: ProblemFieldErrorDto[] = []
  if (!field.allowMultiple && values.length > 1) {
    errors.push({ field: `filters.${field.name}`, message: `${field.name} takes one value` })
  }
  const allowed = field.allowedValues ? new Set(field.allowedValues) : null
  for (const value of values) {
    if (allowed && !allowed.has(value)) {
      errors.push({
        field: `filters.${field.name}`,
        message: `${value} isn't an allowed value for ${field.name}`,
      })
    }
  }
  return errors
}

/** A partial update applied to existing filters: a field left out keeps its values. */
export function mergeFilters(current: Filters, changes: Filters): Filters {
  return { ...current, ...changes }
}
