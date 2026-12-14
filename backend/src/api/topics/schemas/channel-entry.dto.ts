import { IsEnum } from 'class-validator'
import { Channel } from '../../../common/channel.enum'

/** What every channel entry has; the discriminator picks the class that applies. */
export class ChannelEntryDto {
  @IsEnum(Channel)
  channel!: Channel
}
