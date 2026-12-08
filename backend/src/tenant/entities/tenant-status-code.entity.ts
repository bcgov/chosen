import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm'

/** Whether a tenant may use CHOSEN. Seeded by `V1.1.0`; codes are added by migration. */
@Entity('tenant_status_code')
export class TenantStatusCode {
  @PrimaryColumn({ length: 20 })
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
