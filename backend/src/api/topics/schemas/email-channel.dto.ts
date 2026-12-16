import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { Equals } from 'class-validator'
import { Channel } from '../../../common/channel.enum'
import { EmailChannelSettingsDto } from './email-channel-settings.dto'
import { CHANNEL_DESCRIPTION } from './fields'

@ApiSchema({
  name: 'EmailChannel',
  description: 'The email channel of a topic, with its settings.',
})
export class EmailChannelDto extends EmailChannelSettingsDto {
  @ApiProperty({ description: CHANNEL_DESCRIPTION, enum: [Channel.EMAIL], example: Channel.EMAIL })
  @Equals(Channel.EMAIL)
  channel!: Channel.EMAIL
}
