import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { Tenant } from '../../admin/tenants/entities/tenant.entity'
import type { SystemRole } from '../system-role.enum'

/**
 * Client credentials issued through the API Services Portal, and who they call as: exactly one
 * of a tenant or a system role (a database check enforces it). The secret is never stored, and
 * rows are never deleted. Flyway owns the table (V1.1.0).
 */
@Entity('api_client')
export class ApiClient {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /** Arrives as the token's `azp` claim. */
  @Column({ name: 'client_id', type: 'varchar', length: 255 })
  clientId!: string

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId!: string | null

  @ManyToOne(() => Tenant, { nullable: true })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant | null

  @Column({ name: 'system_role', type: 'varchar', length: 20, nullable: true })
  systemRole!: SystemRole | null

  @Column({ type: 'varchar', length: 200 })
  label!: string

  @Column({ type: 'varchar', length: 50, nullable: true })
  flow!: string | null

  /** When the credentials were issued. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null

  @Column({ name: 'rotated_at', type: 'timestamptz', nullable: true })
  rotatedAt!: Date | null

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null

  @Column({ name: 'revoked_by', type: 'varchar', length: 200, nullable: true })
  revokedBy!: string | null
}
