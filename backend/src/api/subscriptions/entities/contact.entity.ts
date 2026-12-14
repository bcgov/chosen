import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { Channel } from '../../../common/channel.enum'
import { Subscription } from './subscription.entity'

/**
 * One email address or phone number belonging to one tenant. The address and external subject ID
 * are encrypted, with lookup hashes; PiiCryptoService reads and writes them. Flyway owns the
 * table (V1.3.0).
 */
@Entity('contact')
export class Contact {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Column({ type: 'varchar', length: 20 })
  channel!: Channel

  @Column({ name: 'address_encrypted', type: 'bytea' })
  addressEncrypted!: Buffer

  @Column({ name: 'address_hash', type: 'varchar', length: 64 })
  addressHash!: string

  @Column({ name: 'external_subject_id_encrypted', type: 'bytea', nullable: true })
  externalSubjectIdEncrypted!: Buffer | null

  @Column({ name: 'external_subject_id_hash', type: 'varchar', length: 64, nullable: true })
  externalSubjectIdHash!: string | null

  @Column({ name: 'key_version', type: 'smallint' })
  keyVersion!: number

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt!: Date | null

  @Column({ name: 'replaced_by', type: 'uuid', nullable: true })
  replacedBy!: string | null

  @OneToMany(() => Subscription, (subscription) => subscription.contact)
  subscriptions!: Subscription[]

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
