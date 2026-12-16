import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Contains, IsOptional, IsString, MaxLength } from 'class-validator'
import { CONFIRM_URL_PLACEHOLDER } from '../templates'

@ApiSchema({ name: 'InlineEmailConfirmation' })
export class InlineEmailConfirmationDto {
  @ApiPropertyOptional({
    description: "The email's subject line.",
    maxLength: 200,
    example: 'Confirm your road closure alerts',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string

  @ApiProperty({
    description: `The email's text. Must include \`${CONFIRM_URL_PLACEHOLDER}\`, where CHOSEN inserts the confirmation link.`,
    maxLength: 5000,
    example: `Confirm you'd like road closure alerts: ${CONFIRM_URL_PLACEHOLDER}`,
  })
  @IsString()
  @MaxLength(5000)
  @Contains(CONFIRM_URL_PLACEHOLDER, { message: `body must include ${CONFIRM_URL_PLACEHOLDER}` })
  body!: string
}
