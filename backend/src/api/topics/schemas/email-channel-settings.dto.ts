import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsOptional, ValidateNested } from 'class-validator'
import { EmailConfirmationTemplateDto } from './email-confirmation-template.dto'
import { EmailMessageTemplateDto } from './email-message-template.dto'
import { IsOneTemplateSource } from './is-one-template-source'

@ApiSchema({ name: 'EmailChannelSettings', description: 'Settings for offering a topic by email.' })
export class EmailChannelSettingsDto {
  @ApiPropertyOptional({
    description:
      "The email CHOSEN sends to ask the person to confirm. Required when the topic's `confirmationRequired` is `true`.",
    type: EmailConfirmationTemplateDto,
  })
  @IsOptional()
  @IsOneTemplateSource()
  @ValidateNested()
  @Type(() => EmailConfirmationTemplateDto)
  confirmationTemplate?: EmailConfirmationTemplateDto

  @ApiPropertyOptional({
    description:
      'Optional. The email CHOSEN sends when a subscription becomes `ACTIVE`. Leave it out to send nothing.',
    type: EmailMessageTemplateDto,
  })
  @IsOptional()
  @IsOneTemplateSource()
  @ValidateNested()
  @Type(() => EmailMessageTemplateDto)
  welcomeTemplate?: EmailMessageTemplateDto
}
