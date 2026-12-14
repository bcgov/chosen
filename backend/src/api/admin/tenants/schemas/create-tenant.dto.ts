import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { Transform } from 'class-transformer'
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator'
import { trim } from '../../../../common/schemas/trim'

@ApiSchema({ name: 'TenantCreate' })
export class CreateTenantDto {
  @ApiProperty({
    description: 'The CSTAR tenant ID, the same one Notify uses.',
    maxLength: 64,
    example: 'c3a7e1d2-8f45-4b6a-9c02-7e1f3d5a8b60',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  externalId!: string

  @ApiProperty({
    description: "The service's name, shown to subscribers on the hosted pages.",
    maxLength: 200,
    example: 'Road Conditions Service',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string

  @ApiProperty({
    description: 'A short, URL-safe name for the tenant, unique across CHOSEN.',
    pattern: '^[a-z0-9][a-z0-9-]{1,62}$',
    example: 'road-conditions',
  })
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{1,62}$/, {
    message:
      'slug must be 2 to 63 lower-case letters, digits or hyphens, starting with a letter or digit',
  })
  slug!: string
}
