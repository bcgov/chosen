import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { IsFilters } from '../filters'
import type { Filters } from '../filters'
import { ACTOR, FILTERS_SCHEMA } from './fields'

@ApiSchema({ name: 'SubscriptionUpdate' })
export class UpdateSubscriptionDto {
  @ApiProperty({
    ...FILTERS_SCHEMA,
    description:
      'The new values. A field left out keeps its values; an empty array matches anything.',
  })
  @IsFilters()
  filters!: Filters

  @ApiPropertyOptional({
    ...ACTOR,
    description: 'Who made the change, as recorded by the tenant, e.g. a staff user ID.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  actor?: string
}
