import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { IsNotEmpty, IsString, MaxLength } from 'class-validator'

@ApiSchema({ name: 'InlineEmailMessage' })
export class InlineEmailMessageDto {
  @ApiProperty({
    description: "The email's subject line.",
    maxLength: 200,
    example: "You're subscribed to road closure alerts",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  subject!: string

  @ApiProperty({
    description: "The email's text.",
    maxLength: 5000,
    example: 'Manage your alerts at ((manageUrl)).',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body!: string
}
