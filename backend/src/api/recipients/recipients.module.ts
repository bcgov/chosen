import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClientsModule } from '../api-clients/api-clients.module'
import { LinksModule } from '../../links/links.module'
import { Tenant } from '../admin/tenants/entities/tenant.entity'
import { TopicsModule } from '../topics/topics.module'
import { RecipientsController } from './recipients.controller'
import { RecipientsService } from './recipients.service'

@Module({
  imports: [TypeOrmModule.forFeature([Tenant]), ApiClientsModule, TopicsModule, LinksModule],
  controllers: [RecipientsController],
  providers: [RecipientsService],
})
export class RecipientsModule {}
