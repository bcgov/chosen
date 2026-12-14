import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { NOTIFY_TEMPLATE_ID } from './fields'
import { InlineEmailConfirmationDto } from './inline-email-confirmation.dto'

@ApiSchema({
  name: 'EmailConfirmationTemplate',
  description: 'The confirmation email. Give either a Notify template ID or inline content.',
})
export class EmailConfirmationTemplateDto {
  @ApiPropertyOptional(NOTIFY_TEMPLATE_ID)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  notifyTemplateId?: string

  @ApiPropertyOptional({
    description: "The email itself, for tenants that don't keep it as a Notify template.",
    type: InlineEmailConfirmationDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineEmailConfirmationDto)
  inline?: InlineEmailConfirmationDto
}
