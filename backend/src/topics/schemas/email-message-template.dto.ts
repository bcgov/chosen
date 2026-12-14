import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { NOTIFY_TEMPLATE_ID } from './fields'
import { InlineEmailMessageDto } from './inline-email-message.dto'

@ApiSchema({
  name: 'EmailMessageTemplate',
  description:
    'An email CHOSEN sends through Notify. Give either a Notify template ID or inline content. CHOSEN fills in `((topicName))`, `((manageUrl))` and `((unsubscribeUrl))`.',
})
export class EmailMessageTemplateDto {
  @ApiPropertyOptional(NOTIFY_TEMPLATE_ID)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  notifyTemplateId?: string

  @ApiPropertyOptional({
    description: "The email itself, for tenants that don't keep it as a Notify template.",
    type: InlineEmailMessageDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineEmailMessageDto)
  inline?: InlineEmailMessageDto
}
