/**
 * "∞ — [ability]" (CR 702.186a, 702.186b): "As long as this permanent is harnessed, it has [ability]". Read here, in the face reader, since the label changes what the line means; the
 * ability after the label is read by the grammar as any other.
 */
import type { Ability } from '@commander-arena/engine';

const INFINITY = /^∞ [—–-] (?=\S)/u;

/** The ability text after the "∞ — " label, or null when the line has none. */
export function infinityText(line: string): string | null {
  const label = INFINITY.exec(line);
  return label === null ? null : line.slice(label[0].length);
}

/**
 * CR 702.186b: the static ability that gives the permanent the abilities of the line while it is harnessed. Null when one of them is not an ability a static ability can give here
 * (activated, triggered or mana), so that the line is refused as a whole.
 */
export function infinityAbilities(abilities: readonly Ability[]): Ability[] | null {
  const built: Ability[] = [];
  for (const ability of abilities) {
    if (ability.kind !== 'triggered' && ability.kind !== 'activated' && ability.kind !== 'mana') {
      return null;
    }
    built.push({
      kind: 'static',
      static: { kind: 'grantAbility', subject: { kind: 'this' }, ability },
      condition: { kind: 'thisHarnessed' },
    });
  }
  return built.length === 0 ? null : built;
}
