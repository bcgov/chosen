import { IsEnum, IsOptional } from 'class-validator'
import { PageQueryDto } from '../../../common/query/page-query.dto'
import { TopicStatus } from '../topic-status.enum'

export class TopicListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(TopicStatus)
  status?: TopicStatus
}
