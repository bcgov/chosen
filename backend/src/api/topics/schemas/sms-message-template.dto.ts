import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { NOTIFY_TEMPLATE_ID } from './fields'
import { InlineSmsMessageDto } from './inline-sms-message.dto'

@ApiSchema({
  name: 'SmsMessageTemplate',
  description:
    'A text CHOSEN sends through Notify. Give either a Notify template ID or inline content. CHOSEN fills in `((topicName))`, `((keyword))` and `((manageUrl))`.',
})
export class SmsMessageTemplateDto {
  @ApiPropertyOptional(NOTIFY_TEMPLATE_ID)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  notifyTemplateId?: string

  @ApiPropertyOptional({
    description: "The text itself, for tenants that don't keep it as a Notify template.",
    type: InlineSmsMessageDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineSmsMessageDto)
  inline?: InlineSmsMessageDto
}
