import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator'
import { trim } from '../../../common/schemas/trim'
import { FilterDataType, FilterMatchType } from '../entities/filter-field.entity'
import {
  ALLOWED_VALUES,
  DATA_TYPE_DESCRIPTION,
  FILTER_FIELD_NAME,
  MATCH_TYPE_DESCRIPTION,
} from './fields'

@ApiSchema({
  name: 'FilterFieldCreate',
  description: 'One way subscribers can narrow a topic, such as by region.',
})
export class CreateFilterFieldDto {
  @ApiProperty({
    description:
      "The field's key in a subscription's `filters`, e.g. `region`. Can't be changed later.",
    pattern: FILTER_FIELD_NAME.source,
    example: 'region',
  })
  @IsString()
  @Matches(FILTER_FIELD_NAME, {
    message:
      'name must start with a lower-case letter, then up to 62 lower-case letters, digits or underscores',
  })
  name!: string

  @ApiPropertyOptional({
    description: 'The field\'s name as people see it on the manage page, e.g. "Region".',
    maxLength: 200,
    example: 'Region',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  label?: string

  @ApiProperty({
    description: DATA_TYPE_DESCRIPTION,
    enum: FilterDataType,
    enumName: 'FilterDataType',
    example: FilterDataType.TEXT,
  })
  @IsEnum(FilterDataType)
  dataType!: FilterDataType

  @ApiProperty({
    description: MATCH_TYPE_DESCRIPTION,
    enum: FilterMatchType,
    enumName: 'FilterMatchType',
    example: FilterMatchType.EXACT,
  })
  @IsEnum(FilterMatchType)
  matchType!: FilterMatchType

  @ApiPropertyOptional({
    description:
      'Whether a subscriber can choose more than one value, e.g. both `victoria` and `nanaimo`. If `false`, they choose at most one.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  allowMultiple?: boolean

  @ApiPropertyOptional({
    description:
      'Subscribers must choose at least one value. If `false`, leaving the field empty matches every value.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  required?: boolean

  @ApiPropertyOptional(ALLOWED_VALUES)
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  allowedValues?: string[] | null
}
