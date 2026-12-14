import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'
import { TenantStatus } from '../tenant-status.enum'

/** A service that uses CHOSEN. Flyway owns the table (V1.1.0). */
@Entity('tenant')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /** The CSTAR tenant ID, the same one Notify uses. */
  @Column({ name: 'external_id', type: 'varchar', length: 64 })
  externalId!: string

  @Column({ type: 'varchar', length: 200 })
  name!: string

  @Column({ type: 'varchar', length: 63 })
  slug!: string

  // The defaults repeat the migration's so TypeORM reads them back after an insert; without
  // them a new tenant comes back with these fields missing.
  @Column({ type: 'varchar', length: 20, default: TenantStatus.ACTIVE })
  status!: TenantStatus

  @Column({ name: 'redirect_url', type: 'varchar', length: 2000, nullable: true })
  redirectUrl!: string | null

  @Column({ name: 'default_pending_expiry_minutes', type: 'integer', default: 1440 })
  defaultPendingExpiryMinutes!: number

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
