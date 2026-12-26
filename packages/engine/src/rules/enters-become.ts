/**
 * "As this creature enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender" (Corrupted Shapeshifter):
 * an `asEntersChoose` of `what` `option` with `becomes`. The controller chooses as the permanent enters (CR 614.12a; the answer is `GameObject.chosen.option`), and the choice
 * is an effect of layer 1a (CR 613.2a: "an 'as ... enters' ability that sets power and toughness"), so it is part of the copiable values (CR 707.2): what copies the permanent
 * gets the chosen power, toughness and keywords. It is made once the permanent is on the battlefield, after any copy effect it enters with, so a permanent that enters as a copy
 * of such a permanent has both effects: the abilities of both, and the power and toughness of its own choice, the later one (CR 613.7; the card's ruling of 2024-06-07).
 * A later copy effect replaces it, as it replaces any copiable value (CR 707.2, 613.7).
 */
import type { Ability, Replacement } from '../ast/types';
import type { ObjectId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { CopiableValues, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues, valuesToCopy } from './copiable';
import { derive } from './derive';
import { matchesFilter } from './select';

/** The copiable values `values` have once the option `option` of their `asEntersChoose` with `becomes` is applied, or null when they have no such choice or name no such option. */
export function valuesBecome(values: CopiableValues, option: string): CopiableValues | null {
  for (const a of values.abilities) {
    if (a.kind !== 'replacement') continue;
    const r = a.replacement;
    if (r.kind !== 'asEntersChoose' || r.what !== 'option' || r.becomes === undefined) continue;
    const at = (r.options ?? []).indexOf(option);
    const form = at < 0 ? undefined : r.becomes[at];
    if (form === undefined) return null;
    const known = new Set(
      values.abilities.flatMap((b) => (b.kind === 'keyword' ? [JSON.stringify(b.keyword)] : [])),
    );
    return {
      ...values,
      characteristics: {
        ...values.characteristics,
        power: form.power,
        toughness: form.toughness,
      },
      abilities: [
        ...values.abilities,
        // CR 113.2c: a second instance of a keyword such as flying would be redundant; the ruling's "the abilities from both effects" is the set of them.
        ...form.keywords
          .filter((k) => !known.has(JSON.stringify(k)))
          .map((keyword) => ({ kind: 'keyword' as const, keyword })),
      ],
    };
  }
  return null;
}

/**
 * CR 614.12a, 613.2a, 707.2: the permanent `object` that just entered becomes what its controller chose as it entered: a copiable effect with a timestamp of its own, later than the
 * copy effect it may have entered with. Nothing changes when it chose nothing of the kind.
 */
export function becomeChosenAsItEnters(state: GameState, object: ObjectId): GameState {
  const obj = state.objects[object];
  const option = obj?.chosen?.option;
  if (obj === undefined || obj.zone !== 'battlefield' || option === undefined) return state;
  const values = valuesBecome(valuesToCopy(state, obj), option);
  if (values === null) return state;
  const [stamp, stamped] = allocateTimestamp(state);
  return {
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${stamp}`,
        timestamp: stamp,
        objects: [object],
        until: 'permanent',
        change: { kind: 'copy', values, asEntersBecomes: true },
      },
    ],
  };
}

type GroupCreature = Extract<Replacement, { kind: 'groupEntersAsCreature' }>;

const isGroupCreature = (
  a: Ability,
): a is Ability & { readonly kind: 'replacement'; readonly replacement: GroupCreature } =>
  a.kind === 'replacement' && a.replacement.kind === 'groupEntersAsCreature';

/** `values` with the creature card type, the subtypes, and the power and toughness of the replacement (CR 613.2a). */
function withCreature(values: CopiableValues, form: GroupCreature): CopiableValues {
  const c = values.characteristics;
  return {
    ...values,
    characteristics: {
      ...c,
      types: c.types.includes('creature') ? c.types : [...c.types, 'creature'],
      subtypes: [...c.subtypes, ...form.subtypes.filter((t) => !c.subtypes.includes(t))],
      power: form.power,
      toughness: form.toughness,
    },
  };
}

/**
 * CR 614.1c, 614.12, 613.2a (Displaced Dinosaurs): the permanent `object` that just entered becomes what the `groupEntersAsCreature` abilities of the other permanents say, as
 * copiable values, before anything can see it otherwise.
 */
export function becomeGroupCreatureAsItEnters(state: GameState, object: ObjectId): GameState {
  let next = state;
  for (const id of state.battlefield) {
    const holder = next.objects[id];
    const obj = next.objects[object];
    if (id === object || holder === undefined || obj?.zone !== 'battlefield') continue;
    // Cheap first: most permanents print no such ability, and a permanent is derived only when it does (a batch of tokens enters one at a time).
    const printed = copiableValues(next, holder).abilities;
    if (!printed.some((p) => isGroupCreature(p))) continue;
    for (const ability of derive(next, holder).abilities) {
      if (!isGroupCreature(ability)) continue;
      const reading = { controller: controllerOf(next, holder), source: id };
      if (!matchesFilter(next, obj, ability.replacement.what, reading)) continue;
      const values = withCreature(valuesToCopy(next, obj), ability.replacement);
      const [stamp, stamped] = allocateTimestamp(next);
      next = {
        ...stamped,
        continuousEffects: [
          ...stamped.continuousEffects,
          {
            id: `ce${stamp}`,
            timestamp: stamp,
            objects: [object],
            until: 'permanent',
            change: { kind: 'copy', values, asEntersBecomes: true },
          },
        ],
      };
    }
  }
  return next;
}
