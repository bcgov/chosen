import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsOptional, IsString, MaxLength } from 'class-validator'

@ApiSchema({ name: 'UnsubscribeAllRequest' })
export class UnsubscribeAllRequestDto {
  @ApiPropertyOptional({
    description: 'Why the contact was unsubscribed, if known. Stored with each consent event.',
    maxLength: 500,
    example: 'Asked by phone to stop everything from us',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string

  @ApiPropertyOptional({
    description:
      'Who asked, as recorded by the tenant, e.g. a staff user ID. Stored in the history.',
    maxLength: 200,
    example: 'staff-4821',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actor?: string
}
