import { ApiProperty, ApiSchema } from '@nestjs/swagger'

@ApiSchema({ name: 'ProblemFieldError', description: 'One field that failed validation.' })
export class ProblemFieldErrorDto {
  @ApiProperty({
    description: 'The path of the field in the request, e.g. `channels[1].smsKeyword`.',
    example: 'slug',
  })
  field!: string

  @ApiProperty({ description: "What's wrong with it.", example: 'slug must match the pattern' })
  message!: string
}
