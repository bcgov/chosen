import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { NOTIFY_TEMPLATE_ID } from './fields'
import { InlineSmsConfirmationDto } from './inline-sms-confirmation.dto'

@ApiSchema({
  name: 'SmsConfirmationTemplate',
  description: 'The confirmation text. Give either a Notify template ID or inline content.',
})
export class SmsConfirmationTemplateDto {
  @ApiPropertyOptional(NOTIFY_TEMPLATE_ID)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  notifyTemplateId?: string

  @ApiPropertyOptional({
    description: "The text itself, for tenants that don't keep it as a Notify template.",
    type: InlineSmsConfirmationDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineSmsConfirmationDto)
  inline?: InlineSmsConfirmationDto
}
