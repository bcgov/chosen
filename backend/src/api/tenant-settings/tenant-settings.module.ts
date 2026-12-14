import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CstarModule } from '../../services/cstar/cstar.module'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { TenantSettingsController } from './tenant-settings.controller'

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), CstarModule],
  controllers: [TenantSettingsController],
})
export class TenantSettingsModule {}
