import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { IsInt, IsOptional, IsUrl, Max, MaxLength, Min } from 'class-validator'

@ApiSchema({ name: 'TenantSettingsUpdate', description: 'Only the settings sent are changed.' })
export class UpdateTenantSettingsDto {
  @ApiPropertyOptional({
    description:
      "Where CHOSEN's hosted pages send the person after they confirm or unsubscribe, usually back to the tenant's app. CHOSEN adds `topic` and `result` to the query string. Must be `https`. The pages only ever redirect to this saved URL, never to one carried in a link. `null` to show CHOSEN's own page.",
    type: String,
    format: 'uri',
    nullable: true,
    maxLength: 2000,
    example: 'https://roads.example.com/alerts/done',
  })
  @IsOptional()
  @MaxLength(2000)
  @IsUrl(
    { protocols: ['https'], require_protocol: true, require_tld: false },
    { message: 'redirectUrl must be an https URL' },
  )
  redirectUrl?: string | null

  @ApiPropertyOptional({
    description:
      "How long a person has to confirm, in minutes, for topics that don't set their own `pendingExpiryMinutes`. Default 1440 (24 hours).",
    minimum: 5,
    maximum: 10080,
    default: 1440,
    example: 1440,
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(10080)
  defaultPendingExpiryMinutes?: number
}
