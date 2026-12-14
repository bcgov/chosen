import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { Topic } from './topic.entity'

/** Rows of `filter_data_type_code`. Phase 2 adds NUMBER. */
export enum FilterDataType {
  TEXT = 'TEXT',
}

/** Rows of `filter_match_type_code`. Phase 2 adds MIN and MAX. */
export enum FilterMatchType {
  EXACT = 'EXACT',
}

/** One way subscribers can narrow a topic. Flyway owns the table (V1.2.0). */
@Entity('filter_field')
export class FilterField {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'topic_id', type: 'uuid' })
  topicId!: string

  @ManyToOne(() => Topic, (topic) => topic.filterFields)
  @JoinColumn({ name: 'topic_id' })
  topic!: Topic

  @Column({ type: 'varchar', length: 63 })
  name!: string

  @Column({ type: 'varchar', length: 200, nullable: true })
  label!: string | null

  @Column({ name: 'data_type', type: 'varchar', length: 20, default: FilterDataType.TEXT })
  dataType!: FilterDataType

  @Column({ name: 'match_type', type: 'varchar', length: 20, default: FilterMatchType.EXACT })
  matchType!: FilterMatchType

  @Column({ name: 'allow_multiple', type: 'boolean', default: true })
  allowMultiple!: boolean

  @Column({ type: 'boolean', default: false })
  required!: boolean

  @Column({ name: 'allowed_values', type: 'jsonb', nullable: true })
  allowedValues!: string[] | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
