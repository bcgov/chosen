import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Channel } from '../../../common/channel.enum'
import { SuppressionReason } from '../suppression-reason.enum'

export enum SuppressionScope {
  TENANT = 'TENANT',
  SHARED = 'SHARED',
}

@ApiSchema({
  name: 'Suppression',
  description: 'An address that must not be sent to, without deleting its subscriptions.',
})
export class SuppressionResponseDto {
  @ApiProperty({
    description: "CHOSEN's ID for the suppression.",
    format: 'uuid',
    example: '5a3c1e9f-7b2d-4d6e-8f40-2b4d6f8a0c17',
  })
  id!: string

  @ApiProperty({
    description: 'Whether an email address or a phone number is suppressed.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.EMAIL,
  })
  channel!: Channel

  @ApiProperty({ description: 'The address that is suppressed.', example: 'person@example.com' })
  address!: string

  @ApiPropertyOptional({
    description:
      'SMS only. The sender number the suppression applies to. `null` means every sender.',
    type: String,
    nullable: true,
    example: null,
  })
  sender!: string | null

  @ApiProperty({
    description:
      "`TENANT`: the tenant's own. `SHARED`: applies to every tenant (an email hard bounce), shown only when it matches one of the tenant's contacts.",
    enum: SuppressionScope,
    enumName: 'SuppressionScope',
    example: SuppressionScope.TENANT,
  })
  scope!: SuppressionScope

  @ApiPropertyOptional({
    description:
      "Why: `MANUAL` (the tenant suppressed it) or `COMPLAINT` (the person marked the tenant's email as spam). `null` for a shared suppression, whose reason isn't shown.",
    enum: [SuppressionReason.MANUAL, SuppressionReason.COMPLAINT],
    nullable: true,
    example: SuppressionReason.MANUAL,
  })
  reason!: SuppressionReason | null

  @ApiPropertyOptional({
    description:
      "The tenant's note on why it suppressed the address. Only on the tenant's own suppressions.",
    type: String,
    nullable: true,
    example: 'Asked by phone not to be contacted',
  })
  note!: string | null

  @ApiProperty({
    description: 'When the suppression started.',
    format: 'date-time',
    example: '2026-11-30T18:05:00Z',
  })
  suppressedAt!: string

  @ApiPropertyOptional({
    description: "When it was lifted; `null` while it's in force.",
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  liftedAt!: string | null
}
