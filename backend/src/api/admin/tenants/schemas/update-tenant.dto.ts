import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'
import { trim } from '../../../../common/schemas/trim'
import { TenantStatus } from '../tenant-status.enum'
import { TENANT_STATUS_DESCRIPTION } from './fields'

/** Only the fields sent are changed. */
@ApiSchema({ name: 'TenantUpdate', description: 'Only the fields sent are changed.' })
export class UpdateTenantDto {
  @ApiPropertyOptional({
    description: "The service's name, shown to subscribers on the hosted pages.",
    maxLength: 200,
    example: 'Road Conditions Service',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string

  @ApiPropertyOptional({
    enum: TenantStatus,
    enumName: 'TenantStatus',
    description: TENANT_STATUS_DESCRIPTION,
    example: TenantStatus.SUSPENDED,
  })
  @IsOptional()
  @IsEnum(TenantStatus)
  status?: TenantStatus
}
