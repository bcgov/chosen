import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { Equals } from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { CHANNEL_DESCRIPTION } from './fields'
import { SmsChannelSettingsDto } from './sms-channel-settings.dto'

@ApiSchema({ name: 'SmsChannel', description: 'The SMS channel of a topic, with its settings.' })
export class SmsChannelDto extends SmsChannelSettingsDto {
  @ApiProperty({ description: CHANNEL_DESCRIPTION, enum: [Channel.SMS], example: Channel.SMS })
  @Equals(Channel.SMS)
  channel!: Channel.SMS
}
