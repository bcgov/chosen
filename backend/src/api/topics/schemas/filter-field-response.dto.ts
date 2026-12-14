import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { FilterDataType, FilterMatchType } from '../entities/filter-field.entity'
import type { FilterField } from '../entities/filter-field.entity'
import { ALLOWED_VALUES, DATA_TYPE_DESCRIPTION, MATCH_TYPE_DESCRIPTION } from './fields'

@ApiSchema({
  name: 'FilterField',
  description: 'One way subscribers can narrow a topic, such as by region.',
})
export class FilterFieldResponseDto {
  @ApiProperty({ description: "The field's key in a subscription's `filters`.", example: 'region' })
  name!: string

  @ApiPropertyOptional({
    description: "The field's name as people see it on the manage page. Absent if not set.",
    example: 'Region',
  })
  label?: string

  @ApiProperty({
    description: DATA_TYPE_DESCRIPTION,
    enum: FilterDataType,
    enumName: 'FilterDataType',
    example: FilterDataType.TEXT,
  })
  dataType!: FilterDataType

  @ApiProperty({
    description: MATCH_TYPE_DESCRIPTION,
    enum: FilterMatchType,
    enumName: 'FilterMatchType',
    example: FilterMatchType.EXACT,
  })
  matchType!: FilterMatchType

  @ApiProperty({
    description: 'Whether a subscriber can choose more than one value.',
    example: true,
  })
  allowMultiple!: boolean

  @ApiProperty({ description: 'Subscribers must choose at least one value.', example: false })
  required!: boolean

  @ApiProperty(ALLOWED_VALUES)
  allowedValues!: string[] | null

  static from(field: FilterField): FilterFieldResponseDto {
    return {
      name: field.name,
      ...(field.label !== null && { label: field.label }),
      dataType: field.dataType,
      matchType: field.matchType,
      allowMultiple: field.allowMultiple,
      required: field.required,
      allowedValues: field.allowedValues,
    }
  }
}
