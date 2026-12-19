/**
 * The flipped status of a permanent applied to its copiable values (CR 710 Flip Cards, CR 110.5). A flip card has two halves (CR 710.1); the top half is its normal characteristics (CR 710.1a),
 * the bottom half alternative ones (CR 710.1b) that the permanent has only on the battlefield and only once it is flipped (CR 710.2). Flipping is status (CR 110.5a, 110.5b), the permanent's own
 * (`GameObject.flipped`): not a copiable value, so a copy is flipped or not by its own status and takes the half that picks (CR 707.3). The halves are part of the copiable values
 * (`CopiableValues.flip`, CR 707.2), so a copy of a flip card has both. Pure: it reads no state, so `rules/copiable.ts` can use it; the effect that flips is `rules/flip-effect.ts`.
 */
import type { CopiableValues, GameObject } from '../state/types';

/** Whether the object is a flipped permanent (CR 110.5, 710.4): only a permanent has status (CR 110.5d), and a new object is never flipped (CR 400.7). */
export function isFlipped(obj: GameObject): boolean {
  return obj.flipped === true && (obj.zone === 'battlefield' || obj.zone === 'phased');
}

const flippedValues = new WeakMap<CopiableValues, CopiableValues>();

/**
 * The values of a flipped permanent whose unflipped values are `values`: the name, supertypes, types, subtypes, power, toughness, loyalty, defense, text and abilities of the bottom half
 * (CR 710.1b, 710.2); the mana cost and the colors stay those of the top half (CR 710.1c: the data of a half carries no color of its own, and the color of a flip card does not change). The
 * alternative half stays among the values, so what copies the permanent has both. A value with no alternative half is not a flip card's and is returned as it is. Made once for each values.
 */
export function applyFlip(values: CopiableValues): CopiableValues {
  const alternative = values.flip;
  if (alternative === undefined) return values;
  let shown = flippedValues.get(values);
  if (shown === undefined) {
    shown = {
      ...values,
      characteristics: {
        ...alternative.characteristics,
        manaCost: values.characteristics.manaCost,
        colors: values.characteristics.colors,
      },
      abilities: alternative.abilities,
    };
    flippedValues.set(values, shown);
  }
  return shown;
}
