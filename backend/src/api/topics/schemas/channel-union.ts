import { getSchemaPath } from '@nestjs/swagger'
import type { ApiPropertyOptions } from '@nestjs/swagger'
import { Channel } from '../../../common/channel.enum'
import { EmailChannelSettingsDto } from './email-channel-settings.dto'
import { EmailChannelDto } from './email-channel.dto'
import { SmsChannelSettingsDto } from './sms-channel-settings.dto'
import { SmsChannelDto } from './sms-channel.dto'

export const CHANNELS_SCHEMA: ApiPropertyOptions = {
  type: 'array',
  items: {
    oneOf: [{ $ref: getSchemaPath(EmailChannelDto) }, { $ref: getSchemaPath(SmsChannelDto) }],
    discriminator: {
      propertyName: 'channel',
      mapping: { EMAIL: getSchemaPath(EmailChannelDto), SMS: getSchemaPath(SmsChannelDto) },
    },
  },
}

/** class-transformer's discriminator, so each entry in `channels` is checked as its channel. */
export const CHANNEL_DISCRIMINATOR = {
  discriminator: {
    property: 'channel',
    subTypes: [
      { value: EmailChannelDto, name: Channel.EMAIL },
      { value: SmsChannelDto, name: Channel.SMS },
    ],
  },
  keepDiscriminatorProperty: true,
}

export type ChannelSettings = EmailChannelSettingsDto | SmsChannelSettingsDto
