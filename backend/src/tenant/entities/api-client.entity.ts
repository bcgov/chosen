import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { ApiClientSystemRoleCode } from './api-client-system-role-code.entity'
import { Tenant } from './tenant.entity'

/**
 * A set of client credentials that may call CHOSEN's API, and who it calls as. The client secret
 * is returned once when the credentials are issued and is never stored.
 *
 * Exactly one of `tenantId` and `systemRole` is set - a client acts either for one tenant or
 * across tenants in a system role. The database enforces it
 * (`api_client_tenant_xor_system_role`).
 */
@Entity('api_client')
export class ApiClient {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  /** The client ID from the API Services Portal, matched against the `azp` claim on a token. */
  @Column({ name: 'client_id', length: 255 })
  clientId!: string

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId!: string | null

  @ManyToOne(() => Tenant, { nullable: true })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant | null

  @Column({ name: 'system_role', type: 'varchar', length: 30, nullable: true })
  systemRole!: string | null

  @ManyToOne(() => ApiClientSystemRoleCode, { nullable: true })
  @JoinColumn({ name: 'system_role', referencedColumnName: 'code' })
  systemRoleCode!: ApiClientSystemRoleCode | null

  @Column({ length: 255 })
  label!: string

  /** The OAuth flow the portal reported for these credentials. */
  @Column({ type: 'varchar', length: 50, nullable: true })
  flow!: string | null

  @Column({ name: 'issued_by', type: 'varchar', nullable: true })
  issuedBy!: string | null

  @Column({ name: 'issued_at', type: 'timestamptz' })
  issuedAt!: Date

  @Column({ name: 'rotated_at', type: 'timestamptz', nullable: true })
  rotatedAt!: Date | null

  @Column({ name: 'revoked_by', type: 'varchar', nullable: true })
  revokedBy!: string | null

  /** Set when the credentials are revoked. A revoked client is refused; rows are never deleted. */
  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', nullable: true })
  updatedBy!: string | null
}
