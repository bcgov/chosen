import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { Tenant } from '../../admin/tenants/entities/tenant.entity'
import { TopicStatus } from '../topic-status.enum'
import { FilterField } from './filter-field.entity'
import { TopicChannel } from './topic-channel.entity'

/** Something people can subscribe to. Flyway owns the table (V1.2.0). */
@Entity('topic')
export class Topic {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @ManyToOne(() => Tenant)
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant

  @Column({ type: 'varchar', length: 64 })
  key!: string

  @Column({ type: 'varchar', length: 200 })
  name!: string

  @Column({ type: 'varchar', length: 2000, nullable: true })
  description!: string | null

  @Column({ name: 'confirmation_required', type: 'boolean', default: true })
  confirmationRequired!: boolean

  @Column({ name: 'pending_expiry_minutes', type: 'integer', nullable: true })
  pendingExpiryMinutes!: number | null

  @Column({ type: 'varchar', length: 20, default: TopicStatus.ACTIVE })
  status!: TopicStatus

  @OneToMany(() => TopicChannel, (channel) => channel.topic)
  channels!: TopicChannel[]

  @OneToMany(() => FilterField, (field) => field.topic)
  filterFields!: FilterField[]

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
