import type { Type } from '@nestjs/common'
import { ApiProperty } from '@nestjs/swagger'

/**
 * A page of `itemType`, as every list returns it. Swagger needs concrete types when the
 * decorators run, so this is a mixin rather than a generic class:
 *
 *   @ApiSchema({ name: 'FooPage', description: 'A page of foos.' })
 *   export class PaginatedFooResponse extends PaginatedResponse(FooResponseDto, 'The foos.') {}
 */
export function PaginatedResponse<T>(itemType: Type<T>, itemsDescription: string) {
  class PaginatedResponseClass {
    @ApiProperty({ description: itemsDescription, type: [itemType] })
    items!: T[]

    @ApiProperty({
      description: 'Pass as `cursor` for the next page; `null` on the last page.',
      type: String,
      nullable: true,
      example: null,
    })
    nextCursor!: string | null
  }
  return PaginatedResponseClass
}
