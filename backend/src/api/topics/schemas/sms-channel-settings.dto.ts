import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Type } from 'class-transformer'
import { IsOptional, IsString, Matches, ValidateNested } from 'class-validator'
import { IsOneTemplateSource } from './is-one-template-source'
import { SmsConfirmationTemplateDto } from './sms-confirmation-template.dto'
import { SmsMessageTemplateDto } from './sms-message-template.dto'

@ApiSchema({ name: 'SmsChannelSettings', description: 'Settings for offering a topic by SMS.' })
export class SmsChannelSettingsDto {
  @ApiPropertyOptional({
    description:
      "The text CHOSEN sends to ask the person to confirm. Required when the topic's `confirmationRequired` is `true`.",
    type: SmsConfirmationTemplateDto,
  })
  @IsOptional()
  @IsOneTemplateSource()
  @ValidateNested()
  @Type(() => SmsConfirmationTemplateDto)
  confirmationTemplate?: SmsConfirmationTemplateDto

  @ApiPropertyOptional({
    description:
      'Optional. The text CHOSEN sends when a subscription becomes `ACTIVE`. Leave it out to send nothing.',
    type: SmsMessageTemplateDto,
  })
  @IsOptional()
  @IsOneTemplateSource()
  @ValidateNested()
  @Type(() => SmsMessageTemplateDto)
  welcomeTemplate?: SmsMessageTemplateDto

  @ApiPropertyOptional({
    description:
      'Optional. The reply CHOSEN sends when someone texts `<keyword> OFF`. Leave it out to use CHOSEN\'s default: "You won\'t get ((topicName)) texts any more."',
    type: SmsMessageTemplateDto,
  })
  @IsOptional()
  @IsOneTemplateSource()
  @ValidateNested()
  @Type(() => SmsMessageTemplateDto)
  optOutReplyTemplate?: SmsMessageTemplateDto

  @ApiProperty({
    description:
      "The topic's keyword, unique across CHOSEN. A subscriber texts `<keyword> YES` to confirm a pending subscription to this topic, and `<keyword> OFF` to unsubscribe from it. Can't be a system keyword (`STOP`, `START`, `HELP`, `INFO`, `YES`) or a word carriers reserve, such as `ARRET` or `AIDE`.",
    pattern: '^[A-Z0-9]{2,10}$',
    example: 'ROADS',
  })
  @IsString()
  @Matches(/^[A-Z0-9]{2,10}$/, { message: 'smsKeyword must be 2 to 10 capital letters or digits' })
  smsKeyword!: string
}
