import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ApiClientsModule } from '../api-clients/api-clients.module'
import { Contact } from '../subscriptions/entities/contact.entity'
import { Suppression } from './entities/suppression.entity'
import { SuppressionsController } from './suppressions.controller'
import { SuppressionsService } from './suppressions.service'

@Module({
  imports: [TypeOrmModule.forFeature([Suppression, Contact]), ApiClientsModule],
  controllers: [SuppressionsController],
  providers: [SuppressionsService],
  exports: [SuppressionsService],
})
export class SuppressionsModule {}
