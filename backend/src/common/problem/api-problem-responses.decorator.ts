import { applyDecorators } from '@nestjs/common'
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger'
import { PROBLEM_CONTENT_TYPE } from './problem.filter'
import { ProblemDto } from '../schemas/problem.dto'

/** The error responses the API reuses, with the wording docs/openapi.yaml gives them. */
const DESCRIPTIONS: Record<number, string> = {
  400: "The request isn't valid.",
  401: 'Missing or invalid credentials.',
  403: 'Signed in, but without the role this needs, or not a member of the tenant.',
  404: 'Not found, or it belongs to another tenant.',
}

/**
 * Documents error responses as problem details. Give a status alone for the shared wording
 * above, or `[status, description]` for one specific to the route.
 *
 * @example
 * ```ts
 * @ApiProblemResponses(400, 401, [409, 'The slug is already registered.'])
 * ```
 */
export function ApiProblemResponses(...responses: (number | [number, string])[]) {
  return applyDecorators(
    ApiExtraModels(ProblemDto),
    ...responses.map((response) => {
      const [status, description] = Array.isArray(response)
        ? response
        : [response, DESCRIPTIONS[response] ?? 'Error.']
      return ApiResponse({
        status,
        description,
        content: { [PROBLEM_CONTENT_TYPE]: { schema: { $ref: getSchemaPath(ProblemDto) } } },
      })
    }),
  )
}
