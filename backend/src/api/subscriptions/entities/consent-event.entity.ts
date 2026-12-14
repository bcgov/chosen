import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm'
import type { Filters } from '../filters'
import { ConsentAction, ConsentMethod } from '../consent.enum'

/**
 * Append-only proof of one change to a subscription. A database trigger refuses updates and
 * deletes. Flyway owns the table (V1.3.0).
 */
@Entity('consent_event')
export class ConsentEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'subscription_id', type: 'uuid' })
  subscriptionId!: string

  @Column({ type: 'varchar', length: 20 })
  action!: ConsentAction

  @Column({ type: 'varchar', length: 20 })
  method!: ConsentMethod

  @Column({ name: 'consent_text', type: 'text', nullable: true })
  consentText!: string | null

  @Column({ type: 'varchar', length: 200, nullable: true })
  actor!: string | null

  @Column({ name: 'source_ip', type: 'inet', nullable: true })
  sourceIp!: string | null

  @Column({ name: 'user_agent', type: 'varchar', length: 500, nullable: true })
  userAgent!: string | null

  @Column({ type: 'jsonb', nullable: true })
  filters!: Filters | null

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason!: string | null

  @Column({ name: 'occurred_at', type: 'timestamptz' })
  occurredAt!: Date

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null
}
