import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import type { Tenant } from '../../admin/tenants/entities/tenant.entity'

@ApiSchema({
  name: 'TenantSettings',
  description: "Settings that apply to all of the tenant's topics.",
})
export class TenantSettingsResponseDto {
  @ApiProperty({
    description:
      "Where CHOSEN's hosted pages send the person after they confirm or unsubscribe, with `topic` and `result` added to the query string. `null` means CHOSEN shows its own page.",
    type: String,
    format: 'uri',
    nullable: true,
    example: 'https://roads.example.com/alerts/done',
  })
  redirectUrl!: string | null

  @ApiProperty({
    description:
      "How long a person has to confirm, in minutes, for topics that don't set their own `pendingExpiryMinutes`.",
    example: 1440,
  })
  defaultPendingExpiryMinutes!: number

  static from(tenant: Tenant): TenantSettingsResponseDto {
    return {
      redirectUrl: tenant.redirectUrl,
      defaultPendingExpiryMinutes: tenant.defaultPendingExpiryMinutes,
    }
  }
}
