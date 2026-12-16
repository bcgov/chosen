import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Tenant } from '../../api/admin/tenants/entities/tenant.entity'
import { CstarClient } from './cstar.client'
import { CstarRoleCacheStore } from './cstar-role-cache.store'
import { CstarRoleCache } from './entities/cstar-role-cache.entity'

/**
 * Import this in any module whose controllers use TenantUserGuard: Nest builds a route's guards
 * in the controller's module, and they need the CSTAR client and the tenant repository.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Tenant, CstarRoleCache])],
  providers: [CstarClient, CstarRoleCacheStore],
  exports: [CstarClient, TypeOrmModule],
})
export class CstarModule {}
