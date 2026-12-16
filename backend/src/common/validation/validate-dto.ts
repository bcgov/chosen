import { BadRequestException } from '@nestjs/common'
import type { ClassConstructor } from 'class-transformer'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import type { ProblemBody } from '../problem/problem.filter'
import { flattenValidationErrors } from './validation.pipe'

/**
 * Validates a body against a DTO chosen at run time, such as by a path parameter, with the same
 * rules as the global pipe: unknown fields refused, failures as one problem with field paths.
 */
export async function validateDto<T extends object>(
  cls: ClassConstructor<T>,
  body: unknown,
): Promise<T> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    const problem: ProblemBody = { detail: 'The request body must be a JSON object.' }
    throw new BadRequestException(problem)
  }
  const instance = plainToInstance(cls, body)
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true })
  if (errors.length > 0) {
    const problem: ProblemBody = {
      detail: "The request isn't valid.",
      errors: flattenValidationErrors(errors),
    }
    throw new BadRequestException(problem)
  }
  return instance
}
