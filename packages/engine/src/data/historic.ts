/** CR 700.6: an object is historic if it has the legendary supertype, the artifact card type or the Saga subtype. */
export function isHistoric(of: {
  readonly types: readonly string[];
  readonly supertypes: readonly string[];
  readonly subtypes: readonly string[];
}): boolean {
  return (
    of.types.includes('artifact') ||
    of.supertypes.includes('legendary') ||
    of.subtypes.includes('Saga')
  );
}
