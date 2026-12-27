/**
 * The exceptions of a copy effect (CR 707.9): "..., except it's a 4/4 black Zombie", "..., except it has no mana cost", "..., except it's a Spirit in addition to its other types
 * and it has ...". They apply as the values are copied, so the final set of a changed characteristic is part of the copiable values of the copy (CR 707.9b), and a
 * characteristic-defining ability of the original that defines a characteristic the exception gives a specific value to is not copied (CR 707.9d: Tarmogoyf copied "except it's
 * 7/7" is 7/7 with no ability that defines its power and toughness). An exception "in addition to its other types" copies those abilities (CR 707.9d, last sentence).
 */
import type { Ability, Effect } from '../ast/types';
import { COLORS, isNonCreatureSubtype } from '../characteristics';
import type { CopiableValues } from '../state/types';

type CopyToken = Extract<Extract<Effect, { kind: 'createToken' }>['token'], { kind: 'copyOf' }>;

/** The exceptions of a copy effect, as `copyOf` carries them. */
export type CopyExceptions = Pick<
  CopyToken,
  | 'addSubtypes'
  | 'addTypes'
  | 'setTypes'
  | 'setCreatureTypes'
  | 'setColors'
  | 'addColors'
  | 'setPt'
  | 'noManaCost'
  | 'notLegendary'
  | 'startingLoyalty'
  | 'abilities'
  | 'setName'
  | 'setSubtypes'
  | 'legendary'
>;

/**
 * The abilities the copy keeps of the original: a characteristic-defining power or toughness is dropped when the exception sets them (CR 707.9d), changeling
 * (CR 702.73a, it defines creature types, CR 604.3) when the exception gives the creature types, devoid (CR 702.114a, it defines color) when it gives the colors.
 */
function copiedAbilities(abilities: readonly Ability[], exceptions: CopyExceptions): Ability[] {
  const kept: Ability[] = [];
  for (const ability of abilities) {
    if (
      ability.kind === 'static' &&
      ability.static.kind === 'characteristicPt' &&
      exceptions.setPt !== undefined
    ) {
      // The exception sets both numbers, so the ability that defines either one has nothing left to define.
      continue;
    }
    if (
      ability.kind === 'keyword' &&
      ((ability.keyword.kind === 'changeling' &&
        (exceptions.setCreatureTypes !== undefined || exceptions.setSubtypes !== undefined)) ||
        (ability.keyword.kind === 'devoid' &&
          (exceptions.setColors !== undefined || exceptions.addColors !== undefined)))
    ) {
      continue;
    }
    kept.push(ability);
  }
  return kept;
}

/**
 * CR 707.9, 110.5c, 707.3: an exception of a copy effect is part of the copiable values of the copy, and so of both halves of a flip card, as the copy takes the half its own status picks
 * (the Dimir Doppelganger that flips as a copy of Jushi Apprentice has its own ability on Tomoya the Revealer). `change` is applied to the values and to the alternative half
 * (`CopiableValues.flip`); the values `change` makes keep the halves of what they came from only through this.
 */
export function alsoOnFlip(
  values: CopiableValues,
  change: (values: CopiableValues) => CopiableValues,
): CopiableValues {
  const top = change(values);
  const alternative = values.flip;
  if (alternative === undefined) return top;
  const { characteristics, abilities } = change({
    characteristics: alternative.characteristics,
    abilities: alternative.abilities,
  });
  return { ...top, flip: { characteristics, abilities } };
}

/**
 * The copiable values of a copy: those of the original with the exceptions applied (CR 707.9), then the abilities the exception gives (CR 707.9a). The creature types an
 * exception sets replace the creature types of the original; its other subtypes (an artifact type, a land type) belong to a card type the copy keeps and stay.
 */
export function withCopyExceptions(
  values: CopiableValues,
  exceptions: CopyExceptions,
): CopiableValues {
  return alsoOnFlip(values, (half) => withCopyExceptionsTo(half, exceptions));
}

/** `withCopyExceptions` for one set of values (the card's, or the alternative half's). */
function withCopyExceptionsTo(values: CopiableValues, exceptions: CopyExceptions): CopiableValues {
  const original = values.characteristics;
  // CR 707.9b (Espers to Magicite): "except it's an artifact and it loses all other card types": the copy has exactly the types the exception gives. A card that is no creature has no creature
  // types, so those go; the subtypes of the other types stay (as `setCreatureTypes` keeps them).
  const losesCreatureTypes =
    exceptions.setTypes !== undefined && !exceptions.setTypes.includes('creature');
  const subtypes =
    exceptions.setSubtypes !== undefined
      ? [...exceptions.setSubtypes]
      : exceptions.setCreatureTypes !== undefined
        ? [
            ...new Set([
              ...original.subtypes.filter((s) => isNonCreatureSubtype(s)),
              ...exceptions.setCreatureTypes,
            ]),
          ]
        : [
            ...new Set([
              ...original.subtypes.filter((s) => !losesCreatureTypes || isNonCreatureSubtype(s)),
              ...(exceptions.addSubtypes ?? []),
            ]),
          ];
  // CR 707.9b (issue 103): "except it's a 4/4 Dragon creature ... in addition to its other types": the card types the exception adds.
  const addedTypes = (exceptions.addTypes ?? []).filter((t) => !original.types.includes(t));
  return {
    characteristics: {
      ...original,
      subtypes,
      ...(exceptions.setTypes !== undefined
        ? { types: [...exceptions.setTypes] }
        : addedTypes.length === 0
          ? {}
          : { types: [...original.types, ...addedTypes] }),
      ...(exceptions.setColors === undefined ? {} : { colors: [...exceptions.setColors] }),
      // CR 707.9b (The Jolly Balloon Man): colors added to the ones copied, each once, in the usual order.
      ...(exceptions.addColors === undefined
        ? {}
        : {
            colors: COLORS.filter(
              (c) => original.colors.includes(c) || exceptions.addColors?.includes(c) === true,
            ),
          }),
      ...(exceptions.setPt === undefined
        ? {}
        : { power: exceptions.setPt.power, toughness: exceptions.setPt.toughness }),
      // CR 707.9a, 707.9b (Mishra, Eminent One): "except its name is ...": the name of the copy is the one the exception gives.
      ...(exceptions.setName === undefined ? {} : { name: exceptions.setName }),
      ...(exceptions.noManaCost === true ? { manaCost: null } : {}),
      // CR 707.9b, 205.4a (Galadriel group 3): "except it's not legendary": the other supertypes stay.
      ...(exceptions.notLegendary === true
        ? { supertypes: original.supertypes.filter((s) => s !== 'legendary') }
        : {}),
      // CR 707.9b, 205.4a (The Eleventh Hour): "except it's a legendary Alien".
      ...(exceptions.legendary === true && !original.supertypes.includes('legendary')
        ? { supertypes: [...original.supertypes, 'legendary' as const] }
        : {}),
      // CR 707.9b, 306.5b (Galadriel group 3): "except its starting loyalty is 1": only a copy of a planeswalker has a loyalty to set.
      ...(exceptions.startingLoyalty !== undefined && original.loyalty !== null
        ? { loyalty: exceptions.startingLoyalty }
        : {}),
    },
    abilities: [...copiedAbilities(values.abilities, exceptions), ...(exceptions.abilities ?? [])],
    // CR 709.5b: the halves of a copied Room are part of the copiable values.
    ...(values.doors === undefined ? {} : { doors: values.doors }),
  };
}
