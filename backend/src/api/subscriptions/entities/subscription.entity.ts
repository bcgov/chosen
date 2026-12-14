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
import { Topic } from '../../topics/entities/topic.entity'
import { SubscriptionStatus } from '../subscription-status.enum'
import { Contact } from './contact.entity'
import { SubscriptionFilterValue } from './subscription-filter-value.entity'

/** One contact subscribed to one topic, at most once. Flyway owns the table (V1.3.0). */
@Entity('subscription')
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'topic_id', type: 'uuid' })
  topicId!: string

  @ManyToOne(() => Topic)
  @JoinColumn({ name: 'topic_id' })
  topic!: Topic

  @Column({ name: 'contact_id', type: 'uuid' })
  contactId!: string

  @ManyToOne(() => Contact, (contact) => contact.subscriptions)
  @JoinColumn({ name: 'contact_id' })
  contact!: Contact

  @Column({ type: 'varchar', length: 20 })
  status!: SubscriptionStatus

  @Column({ name: 'token_version', type: 'integer', default: 1 })
  tokenVersion!: number

  /** When the person subscribed, or last subscribed again. The API calls it createdAt. */
  @Column({ name: 'subscribed_at', type: 'timestamptz' })
  subscribedAt!: Date

  @Column({ name: 'pending_expires_at', type: 'timestamptz', nullable: true })
  pendingExpiresAt!: Date | null

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null

  @Column({ name: 'unsubscribed_at', type: 'timestamptz', nullable: true })
  unsubscribedAt!: Date | null

  @OneToMany(() => SubscriptionFilterValue, (value) => value.subscription)
  filterValues!: SubscriptionFilterValue[]

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
