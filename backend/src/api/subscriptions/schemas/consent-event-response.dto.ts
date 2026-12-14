import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { ConsentAction, ConsentMethod } from '../consent.enum'
import type { ConsentEvent } from '../entities/consent-event.entity'
import type { Filters } from '../filters'
import { FILTERS_SCHEMA } from './fields'

export const nullableString = (description: string, example: string | null) => ({
  description,
  type: String,
  nullable: true,
  example,
})

@ApiSchema({
  name: 'ConsentEvent',
  description: 'A permanent record of one change to a subscription. Never edited or deleted.',
})
export class ConsentEventResponseDto {
  @ApiProperty({
    description: "CHOSEN's ID for the event.",
    format: 'uuid',
    example: 'e2a4c6e8-0b1d-4f3a-95c7-9e1b3d5f7a92',
  })
  id!: string

  @ApiProperty({
    description: 'The subscription that changed.',
    format: 'uuid',
    example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
  })
  subscriptionId!: string

  @ApiProperty({
    description: 'What happened.',
    enum: ConsentAction,
    enumName: 'ConsentAction',
    example: ConsentAction.OPT_IN,
  })
  action!: ConsentAction

  @ApiProperty({
    description:
      "How it happened, e.g. the tenant's form, a reply to a text, or CHOSEN itself (`SYSTEM`, for expiry).",
    enum: ConsentMethod,
    enumName: 'ConsentMethod',
    example: ConsentMethod.WEB_FORM,
  })
  method!: ConsentMethod

  @ApiProperty(
    nullableString(
      'The wording the person was shown. For `OPT_IN`, what the tenant sent; for `CONFIRM`, the message CHOSEN sent.',
      'Send me road closure alerts by text for the regions I selected. Reply STOP to cancel.',
    ),
  )
  text!: string | null

  @ApiProperty(
    nullableString("Who acted, if it wasn't the person themselves, e.g. a staff user ID.", null),
  )
  actor!: string | null

  @ApiProperty(nullableString('The IP address the change came from, if known.', '203.0.113.42'))
  sourceIp!: string | null

  @ApiProperty(nullableString('The browser user agent the change came from, if known.', null))
  userAgent!: string | null

  @ApiProperty({
    ...FILTERS_SCHEMA,
    nullable: true,
    description: 'The filters after the change, for `OPT_IN` and `FILTERS_CHANGED`.',
  })
  filters!: Filters | null

  @ApiProperty(
    nullableString(
      'Why the subscription was ended, if the person or tenant said. For `OPT_OUT`.',
      null,
    ),
  )
  reason!: string | null

  @ApiProperty({
    description: 'When it happened.',
    format: 'date-time',
    example: '2026-11-25T02:14:07Z',
  })
  occurredAt!: string

  static from(event: ConsentEvent): ConsentEventResponseDto {
    return {
      id: event.id,
      subscriptionId: event.subscriptionId,
      action: event.action,
      method: event.method,
      text: event.consentText,
      actor: event.actor,
      sourceIp: event.sourceIp,
      userAgent: event.userAgent,
      filters: event.filters,
      reason: event.reason,
      occurredAt: event.occurredAt.toISOString(),
    }
  }
}
