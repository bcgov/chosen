import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { ProblemFieldErrorDto } from './problem-field-error.dto'

/** RFC 9457 problem details, the body of every error response. */
@ApiSchema({ name: 'Problem', description: 'RFC 9457 problem details.' })
export class ProblemDto {
  @ApiProperty({
    description: 'Identifies the kind of problem. `about:blank` when the status code says enough.',
    format: 'uri-reference',
    example: 'about:blank',
  })
  type!: string

  @ApiProperty({
    description: 'A short summary of the kind of problem, the same for every occurrence.',
    example: 'Bad Request',
  })
  title!: string

  @ApiProperty({ description: 'The HTTP status code.', example: 400 })
  status!: number

  @ApiPropertyOptional({
    description: 'What went wrong this time, in words a developer can act on.',
    example: "The request body isn't valid.",
  })
  detail?: string

  @ApiPropertyOptional({
    description: 'The request path the problem happened on.',
    example: '/api/v1/admin/tenants',
  })
  instance?: string

  @ApiPropertyOptional({
    description: 'Field-level validation errors.',
    type: [ProblemFieldErrorDto],
  })
  errors?: ProblemFieldErrorDto[]
}
