/** The keys of a filter that name a kind of permanent and its controller, and nothing a +1/+1 counter, damage or a keyword could change. */
const KIND_KEYS: ReadonlySet<string> = new Set([
  'types',
  'notTypes',
  'subtypes',
  'supertypes',
  'controller',
  'zone',
  'token',
  'colors',
  // "Other" is every one but the source, which nothing a counter or a keyword does changes (CR 109.3).
  'other',
]);
export const namesKindOnly = (filter: object): boolean =>
  Object.keys(filter).every((key) => KIND_KEYS.has(key));
