import type { ValidationError } from 'class-validator';

/** A schema diagnostic names at most this many fields. */
const MAX_VALIDATION_FIELDS = 10;

/** Lists the invalid field paths of a provider response without its values. */
export function validationFields(errors: ValidationError[], prefix = ''): string[] {
  return errors
    .flatMap((error) => {
      const path = `${prefix}${error.property ?? 'response'}`;

      return [
        ...(error.constraints ? [path] : []),
        ...validationFields(error.children ?? [], `${path}.`),
      ];
    })
    .slice(0, MAX_VALIDATION_FIELDS);
}
