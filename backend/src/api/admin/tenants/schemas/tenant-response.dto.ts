import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import type { Tenant } from '../entities/tenant.entity'
import { TenantStatus } from '../tenant-status.enum'
import { TENANT_STATUS_DESCRIPTION } from './fields'

/** A service that uses CHOSEN. */
@ApiSchema({ name: 'Tenant', description: 'A service that uses CHOSEN.' })
export class TenantResponseDto {
  @ApiProperty({
    description: "CHOSEN's ID for the tenant.",
    format: 'uuid',
    example: '5b1e8f3a-2c47-4d9e-a613-0f8d2b7c9e14',
  })
  id!: string

  @ApiProperty({
    description: 'The CSTAR tenant ID, the same one Notify uses.',
    example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  })
  externalId!: string

  @ApiProperty({
    description: "The service's name, shown to subscribers on the hosted pages.",
    example: 'Road Conditions Service',
  })
  name!: string

  @ApiProperty({
    description: 'A short, URL-safe name for the tenant.',
    example: 'road-conditions',
  })
  slug!: string

  @ApiProperty({
    enum: TenantStatus,
    enumName: 'TenantStatus',
    description: TENANT_STATUS_DESCRIPTION,
  })
  status!: TenantStatus

  @ApiProperty({
    description: 'When the tenant was registered.',
    format: 'date-time',
    example: '2026-10-15T16:20:00Z',
  })
  createdAt!: string

  static from(tenant: Tenant): TenantResponseDto {
    return {
      id: tenant.id,
      externalId: tenant.externalId,
      name: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      createdAt: tenant.createdAt.toISOString(),
    }
  }
}
