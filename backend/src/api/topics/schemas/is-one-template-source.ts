import { registerDecorator } from 'class-validator'
import type { ValidationArguments, ValidationOptions } from 'class-validator'

/**
 * Checks that a template object names exactly one source: a Notify template, or inline content.
 * Put it on the property that holds the template.
 */
export function IsOneTemplateSource(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'isOneTemplateSource',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: (args: ValidationArguments) =>
          `${args.property} must have exactly one of notifyTemplateId or inline`,
        ...options,
      },
      validator: {
        validate(value: unknown) {
          if (value === undefined || value === null) return true
          const template = value as { notifyTemplateId?: unknown; inline?: unknown }
          return (template.notifyTemplateId === undefined) !== (template.inline === undefined)
        },
      },
    })
}
