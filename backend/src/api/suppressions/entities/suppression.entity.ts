import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm'
import { Channel } from '../../../common/channel.enum'
import { SuppressionReason } from '../suppression-reason.enum'

@Entity('suppression')
export class Suppression {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /** `null` for a hard bounce, which applies to every tenant. */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId!: string | null

  @Column({ type: 'varchar', length: 20 })
  channel!: Channel

  @Column({ name: 'address_encrypted', type: 'bytea' })
  addressEncrypted!: Buffer

  @Column({ name: 'address_hash', type: 'varchar', length: 64 })
  addressHash!: string

  @Column({ name: 'key_version', type: 'smallint' })
  keyVersion!: number

  @Column({ type: 'varchar', length: 20, nullable: true })
  sender!: string | null

  @Column({ type: 'varchar', length: 20 })
  reason!: SuppressionReason

  @Column({ type: 'varchar', length: 500, nullable: true })
  note!: string | null

  @Column({ name: 'notify_event_id', type: 'varchar', length: 200, nullable: true })
  notifyEventId!: string | null

  @Column({ name: 'suppressed_at', type: 'timestamptz', default: () => 'NOW()' })
  suppressedAt!: Date

  @Column({ name: 'lifted_at', type: 'timestamptz', nullable: true })
  liftedAt!: Date | null

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @Column({ name: 'lifted_by', type: 'varchar', length: 200, nullable: true })
  liftedBy!: string | null
}
