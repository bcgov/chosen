import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CstarModule } from '../cstar/cstar.module'
import { AdminTenantsController } from './admin-tenants.controller'
import { Tenant } from './entities/tenant.entity'
import { TenantSettingsController } from './tenant-settings.controller'
import { TenantsService } from './tenants.service'

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), CstarModule],
  controllers: [AdminTenantsController, TenantSettingsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
