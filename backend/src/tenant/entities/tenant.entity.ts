import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { TenantStatusCode } from './tenant-status-code.entity'

/**
 * A service that uses CHOSEN. Its own services call as one of its `api_client` rows and see only
 * its own data.
 */
@Entity('tenant')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /**
   * The CSTAR tenant ID, the same one Notify uses, so the two systems agree on who a tenant is.
   * The API returns this as `tenantId`, never the internal `id`.
   */
  @Column({ name: 'external_id', length: 100 })
  externalId!: string

  @Column({ length: 255 })
  name!: string

  /** Short name used in CHOSEN's own URLs. */
  @Column({ length: 100 })
  slug!: string

  @Column({ type: 'varchar', length: 20 })
  status!: string

  @ManyToOne(() => TenantStatusCode)
  @JoinColumn({ name: 'status', referencedColumnName: 'code' })
  statusCode!: TenantStatusCode

  /**
   * Where the hosted pages send the person after they confirm or unsubscribe, for every topic.
   * Null means CHOSEN shows its own page. The database requires `https`, so a plain-http value
   * cannot be saved even if validation is bypassed.
   */
  @Column({ name: 'redirect_url', type: 'varchar', length: 2048, nullable: true })
  redirectUrl!: string | null

  /** Confirmation window for topics that do not set their own. */
  @Column({ name: 'default_pending_expiry_minutes', type: 'int', default: 1440 })
  defaultPendingExpiryMinutes!: number

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', nullable: true })
  updatedBy!: string | null
}
