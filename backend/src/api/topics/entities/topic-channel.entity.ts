import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import { Channel } from '../../../common/channel.enum'
import type { InlineMessage } from '../templates'
import { Topic } from './topic.entity'

/**
 * A channel a topic is offered on, with its settings. Each template is a Notify template ID or
 * inline content, never both (the database checks). Flyway owns the table (V1.2.0).
 */
@Entity('topic_channel')
export class TopicChannel {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column({ name: 'topic_id', type: 'uuid' })
  topicId!: string

  @ManyToOne(() => Topic, (topic) => topic.channels)
  @JoinColumn({ name: 'topic_id' })
  topic!: Topic

  @Column({ type: 'varchar', length: 20 })
  channel!: Channel

  @Column({ name: 'confirmation_template_id', type: 'varchar', length: 100, nullable: true })
  confirmationTemplateId!: string | null

  @Column({ name: 'confirmation_template_inline', type: 'jsonb', nullable: true })
  confirmationTemplateInline!: InlineMessage | null

  @Column({ name: 'welcome_template_id', type: 'varchar', length: 100, nullable: true })
  welcomeTemplateId!: string | null

  @Column({ name: 'welcome_template_inline', type: 'jsonb', nullable: true })
  welcomeTemplateInline!: InlineMessage | null

  @Column({ name: 'opt_out_reply_template_id', type: 'varchar', length: 100, nullable: true })
  optOutReplyTemplateId!: string | null

  @Column({ name: 'opt_out_reply_template_inline', type: 'jsonb', nullable: true })
  optOutReplyTemplateInline!: InlineMessage | null

  @Column({ name: 'sms_keyword', type: 'varchar', length: 10, nullable: true })
  smsKeyword!: string | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @Column({ name: 'created_by', type: 'varchar', length: 200, nullable: true })
  createdBy!: string | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy!: string | null
}
