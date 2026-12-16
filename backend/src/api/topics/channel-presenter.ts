import { Channel } from '../../common/channel.enum'
import type { TopicChannel } from './entities/topic-channel.entity'
import { EmailChannelDto } from './schemas/email-channel.dto'
import { SmsChannelDto } from './schemas/sms-channel.dto'
import { fromStored } from './templates'

/** A stored channel as the API returns it. */
export function channelFrom(row: TopicChannel): EmailChannelDto | SmsChannelDto {
  const confirmationTemplate = fromStored(
    row.confirmationTemplateId,
    row.confirmationTemplateInline,
  )
  const welcomeTemplate = fromStored(row.welcomeTemplateId, row.welcomeTemplateInline)
  if (row.channel === Channel.EMAIL) {
    return { channel: Channel.EMAIL, confirmationTemplate, welcomeTemplate } as EmailChannelDto
  }
  return {
    channel: Channel.SMS,
    smsKeyword: row.smsKeyword ?? '',
    confirmationTemplate,
    welcomeTemplate,
    optOutReplyTemplate: fromStored(row.optOutReplyTemplateId, row.optOutReplyTemplateInline),
  } as SmsChannelDto
}
