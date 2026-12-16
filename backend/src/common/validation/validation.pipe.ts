import type { ValidationError } from '@nestjs/common'
import { BadRequestException, ValidationPipe } from '@nestjs/common'
import type { ProblemBody } from '../problem/problem.filter'
import { ProblemFieldErrorDto } from '../schemas/problem-field-error.dto'

/**
 * Validates and converts every request body, query and path DTO.
 *
 * Unknown fields are refused rather than ignored, so a misspelt field is a `400` instead of a
 * silent no-op. Failures become one problem with an entry for each field, named by its path in
 * the request, such as `channels[1].smsKeyword`.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => {
      const body: ProblemBody = {
        detail: "The request isn't valid.",
        errors: flattenValidationErrors(errors),
      }
      return new BadRequestException(body)
    },
  })
}

/** One entry for each failed constraint, with the field's path from the top of the request. */
export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): ProblemFieldErrorDto[] {
  return errors.flatMap((error) => {
    const field = joinPath(parent, error.property)
    const own = Object.values(error.constraints ?? {}).map((message) => ({ field, message }))
    return [...own, ...flattenValidationErrors(error.children ?? [], field)]
  })
}

// Array items arrive as numeric property names; they read better as `channels[1]`.
function joinPath(parent: string, property: string): string {
  if (/^\d+$/.test(property)) return `${parent}[${property}]`
  return parent ? `${parent}.${property}` : property
}
