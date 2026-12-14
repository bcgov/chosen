import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Tenant } from '../tenants/entities/tenant.entity'
import { CstarClient } from './cstar.client'

/**
 * Import this in any module whose controllers use TenantUserGuard: Nest builds a route's guards
 * in the controller's module, and they need the CSTAR client and the tenant repository.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Tenant])],
  providers: [CstarClient],
  exports: [CstarClient, TypeOrmModule],
})
export class CstarModule {}
