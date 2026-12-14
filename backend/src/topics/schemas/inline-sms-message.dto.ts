import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { IsNotEmpty, IsString, MaxLength } from 'class-validator'

@ApiSchema({ name: 'InlineSmsMessage' })
export class InlineSmsMessageDto {
  @ApiProperty({
    description: 'The text message.',
    maxLength: 1600,
    example: "You'll now get ((topicName)) texts. Reply ((keyword)) OFF to stop.",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1600)
  body!: string
}
