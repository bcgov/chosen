import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Channel } from '../../../common/channel.enum'

@ApiSchema({ name: 'Recipient', description: 'One person to send the message to.' })
export class RecipientResponseDto {
  @ApiProperty({
    description:
      'The subscription this recipient matched through. Send it back in delivery events.',
    format: 'uuid',
    example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
  })
  subscriptionId!: string

  @ApiProperty({
    description: 'The channel to send on.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.SMS,
  })
  channel!: Channel

  @ApiProperty({
    description: 'Where to send it: an email address, or a phone number in E.164.',
    example: '+12505550123',
  })
  address!: string

  @ApiPropertyOptional({
    description: "The tenant's own ID for the person, if it gave one.",
    type: String,
    nullable: true,
    example: '4f7a2c9e1b3d5f6a8c0e2b4d6f8a1c3e',
  })
  externalSubjectId!: string | null

  @ApiProperty({
    description:
      "The hosted unsubscribe page for this recipient and topic, with a signed token. Put it in the message body. Opening it only shows the page; the person presses a button to unsubscribe, so mail scanners that open links can't. Stops working once the person unsubscribes.",
    format: 'uri',
    example:
      'https://chosen.digital.gov.bc.ca/unsubscribe/AQEBfJ4qQQs9Tm-KFS1Ma44PMQAAAAG-jQFFhHqbLfcK53uBFN7U',
  })
  unsubscribeUrl!: string

  @ApiProperty({
    description:
      "The same token at CHOSEN's API, for email clients' one-click unsubscribe (RFC 8058). Put it only in `List-Unsubscribe: <oneClickUnsubscribeUrl>`, with `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, never in the body. Only that `POST` unsubscribes. SMS recipients get one too, but have no use for it.",
    format: 'uri',
    example:
      'https://chosen.api.gov.bc.ca/api/v1/public/unsubscribe/AQEBfJ4qQQs9Tm-KFS1Ma44PMQAAAAG-jQFFhHqbLfcK53uBFN7U',
  })
  oneClickUnsubscribeUrl!: string
}
