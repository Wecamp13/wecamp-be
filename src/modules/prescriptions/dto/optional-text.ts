export function optionalText({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
}
