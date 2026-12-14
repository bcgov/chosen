import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { STATUS_CODES } from 'node:http'
import type { Request, Response } from 'express'
import { ProblemFieldErrorDto } from '../schemas/problem-field-error.dto'
import { ProblemDto } from '../schemas/problem.dto'

export const PROBLEM_CONTENT_TYPE = 'application/problem+json'

/** What a CHOSEN service throws to fill in a problem's detail and field errors. */
export interface ProblemBody {
  detail: string
  errors?: ProblemFieldErrorDto[]
}

/**
 * Writes every error as RFC 9457 problem details (`application/problem+json`), the format
 * docs/openapi.yaml promises for every error response.
 *
 * An HttpException's message becomes `detail`. One thrown with a {@link ProblemBody} keeps its
 * field errors. Anything else is a bug: it's logged and answered with a bare `500`, so no
 * internal detail reaches the caller.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name)

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp()
    const request = http.getRequest<Request>()
    const response = http.getResponse<Response>()

    const problem = this.toProblem(exception)
    problem.instance = request.originalUrl?.split('?')[0]

    response.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem)
  }

  private toProblem(exception: unknown): ProblemDto {
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : exception,
      )
      return problemFor(HttpStatus.INTERNAL_SERVER_ERROR, 'Something went wrong on our side.')
    }

    const status = exception.getStatus()
    const body = exception.getResponse()
    if (isProblemBody(body)) {
      return { ...problemFor(status, body.detail), ...(body.errors && { errors: body.errors }) }
    }
    return problemFor(status, detailOf(body, exception.message))
  }
}

function problemFor(status: number, detail: string): ProblemDto {
  return { type: 'about:blank', title: STATUS_CODES[status] ?? 'Error', status, detail }
}

function isProblemBody(body: unknown): body is ProblemBody {
  return (
    typeof body === 'object' && body !== null && typeof (body as ProblemBody).detail === 'string'
  )
}

// Nest's own exceptions carry `{ message }`, where message may be a string or a list.
function detailOf(body: string | object, fallback: string): string {
  if (typeof body === 'string') return body
  const message = (body as { message?: unknown }).message
  if (typeof message === 'string') return message
  if (Array.isArray(message)) return message.join('; ')
  return fallback
}
