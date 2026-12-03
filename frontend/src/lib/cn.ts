/** Joins class names, skipping falsy ones: cn('a', on && 'b'). */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}
