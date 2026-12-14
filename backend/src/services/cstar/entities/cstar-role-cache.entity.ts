import { Column, Entity, PrimaryColumn } from 'typeorm'

/** One cached CSTAR answer: a staff member's CHOSEN roles in one tenant. */
@Entity('cstar_role_cache')
export class CstarRoleCache {
  @PrimaryColumn({ name: 'tenant_external_id', type: 'varchar', length: 64 })
  tenantExternalId!: string

  @PrimaryColumn({ name: 'sso_user_id', type: 'varchar', length: 128 })
  ssoUserId!: string

  @Column({ type: 'text', array: true })
  roles!: string[]

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date
}
