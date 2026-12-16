import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { IsNotEmpty, IsString, MaxLength } from 'class-validator'
import { CONFIRM_URL_PLACEHOLDER } from '../templates'

@ApiSchema({ name: 'InlineSmsConfirmation' })
export class InlineSmsConfirmationDto {
  @ApiProperty({
    description: `The text message. Must tell the person to reply \`YES\`, or \`<keyword> YES\`; \`${CONFIRM_URL_PLACEHOLDER}\` is optional.`,
    maxLength: 5000,
    example:
      'Reply ROADS YES to get road closure alerts by text. Msg & data rates may apply. Reply STOP to cancel.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body!: string
}
