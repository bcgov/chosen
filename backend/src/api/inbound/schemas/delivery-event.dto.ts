import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator'
import { Channel } from '../../../common/channel.enum'

export enum DeliveryEventType {
  EMAIL_HARD_BOUNCE = 'EMAIL_HARD_BOUNCE',
  EMAIL_COMPLAINT = 'EMAIL_COMPLAINT',
  SMS_OPTED_OUT = 'SMS_OPTED_OUT',
}

@ApiSchema({ name: 'DeliveryEvent' })
export class DeliveryEventDto {
  @ApiProperty({
    description: "Notify's ID for this event. Used to ignore repeat deliveries.",
    maxLength: 200,
    example: 'b7e2c4a1-9d3f-4e8a-b6c0-1f2e3d4c5b6a',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  eventId!: string

  @ApiProperty({
    description:
      'What happened to the message; see `receiveDeliveryEvent` for what CHOSEN does with each.',
    enum: DeliveryEventType,
    enumName: 'DeliveryEventType',
    example: DeliveryEventType.EMAIL_HARD_BOUNCE,
  })
  @IsEnum(DeliveryEventType)
  type!: DeliveryEventType

  @ApiPropertyOptional({
    description: 'The CSTAR tenant ID the message was sent for. Required for `EMAIL_COMPLAINT`.',
    maxLength: 64,
    example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string

  @ApiProperty({
    description: 'The channel the message was sent on.',
    enum: Channel,
    enumName: 'Channel',
    example: Channel.EMAIL,
  })
  @IsEnum(Channel)
  channel!: Channel

  @ApiProperty({
    description: 'The address the message was sent to.',
    maxLength: 320,
    example: 'person@example.com',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  address!: string

  @ApiPropertyOptional({
    description: 'Required for `SMS_OPTED_OUT`: the number Notify sent from.',
    example: '+12505550100',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sender?: string

  @ApiPropertyOptional({
    description: 'If Notify knows which subscription the message was sent for.',
    format: 'uuid',
    example: '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31',
  })
  @IsOptional()
  @IsUUID()
  subscriptionId?: string

  @ApiProperty({
    description: 'When the provider reported it.',
    format: 'date-time',
    example: '2026-12-01T16:42:10Z',
  })
  @IsISO8601({ strict: true })
  occurredAt!: string
}
