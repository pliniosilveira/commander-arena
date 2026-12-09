/**
 * The words of two restrictions on mana of the Eldrazi Incursion deck (issue 115, CR 106.6): "colorless Eldrazi spells or activate abilities of colorless Eldrazi" (Eldrazi Temple,
 * CR 105.2c, 109.2) and "a spell with devoid" (Corrupted Crossroads, CR 702.114a), as the cards print them after "Spend this mana only to cast".
 */
import { pluralSubtype } from './filter-text';

/** Null for a restriction that is neither: the other wordings say it. */
export function spendOnEldraziWords(spend: {
  readonly subtypes?: readonly string[];
  readonly types?: readonly string[];
  readonly colorless?: true;
  readonly alsoAbilities?: true;
  readonly devoid?: true;
  readonly multicolored?: true;
}): string | null {
  if (spend.devoid === true) return 'a spell with devoid';
  // CR 105.2b (Obsidian Obelisk): a spell with two or more colors.
  if (spend.multicolored === true) return 'a multicolored spell';
  const subtypes = spend.subtypes ?? [];
  if (spend.colorless !== true || subtypes.length === 0 || spend.types !== undefined) return null;
  const spells = `colorless ${subtypes.join(' or ')} spells`;
  if (spend.alsoAbilities !== true) return spells;
  return `${spells} or activate abilities of colorless ${subtypes.map(pluralSubtype).join(' or ')}`;
}
