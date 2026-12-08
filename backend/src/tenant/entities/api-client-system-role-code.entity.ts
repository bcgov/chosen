import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm'

/** What a cross-tenant API client may do. A system client has one of these instead of a tenant. */
@Entity('api_client_system_role_code')
export class ApiClientSystemRoleCode {
  @PrimaryColumn({ length: 30 })
  code!: string

  @Column({ length: 255 })
  description!: string

  @Column({ name: 'display_name', length: 100 })
  displayName!: string

  @Column({ name: 'sort_order', type: 'int', default: 999 })
  sortOrder!: number

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', nullable: true })
  updatedBy!: string | null
}
