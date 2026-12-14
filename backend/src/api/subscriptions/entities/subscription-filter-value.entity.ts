import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm'
import { FilterField } from '../../topics/entities/filter-field.entity'
import { Subscription } from './subscription.entity'

/** One filter value a subscriber chose. Replaced, never edited. Flyway owns the table (V1.3.0). */
@Entity('subscription_filter_value')
export class SubscriptionFilterValue {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'subscription_id', type: 'uuid' })
  subscriptionId!: string

  @ManyToOne(() => Subscription, (subscription) => subscription.filterValues)
  @JoinColumn({ name: 'subscription_id' })
  subscription!: Subscription

  @Column({ name: 'filter_field_id', type: 'uuid' })
  filterFieldId!: string

  @ManyToOne(() => FilterField)
  @JoinColumn({ name: 'filter_field_id' })
  filterField!: FilterField

  @Column({ name: 'value_text', type: 'varchar', length: 200 })
  valueText!: string

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null
}
