import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { ArrayUnique, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'
import { trim } from '../../../common/schemas/trim'
import { ALLOWED_VALUES } from './fields'

@ApiSchema({ name: 'FilterFieldUpdate', description: 'Only the fields sent are changed.' })
export class UpdateFilterFieldDto {
  @ApiPropertyOptional({
    description: "The field's name as subscribers see it, e.g. on the manage page.",
    maxLength: 200,
    example: 'Region',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  label?: string

  @ApiPropertyOptional({
    ...ALLOWED_VALUES,
    description:
      'The values subscribers can choose from. `null` to allow any value. Removing a value that subscriptions still use is refused.',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  allowedValues?: string[] | null
}
