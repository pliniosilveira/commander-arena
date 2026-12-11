/**
 * "Return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color.'\" ~ loses all other abilities."
 * (CR 303.4f, 613.1d, 613.1f, 205.1a, 400.7; `moveToZone.asAura`, Harold and Bob, First Numens): the permanent a card becomes as it is put onto the battlefield is an Aura enchantment from
 * the moment it exists, as four continuous effects of its own that last as long as it stays on the battlefield (a new object each time, CR 400.7), in the order the text gives them:
 * layer 4 its card types are enchantment and its subtypes Aura (supertypes, name and colors stay), then layer 6 it loses all its abilities, has the enchant ability and then has the
 * abilities the effect gives (later timestamps, so nothing it gives is lost). What it may enchant, and what state-based actions check (CR 704.5m), is read from the abilities it has
 * now (`rules/attach.ts`), so once this has been applied the `attach` that follows works as it does for any Aura.
 */
import type { ObjectId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { AsAura, ContinuousChange, GameState } from '../state/types';

export function enterAsAura(state: GameState, id: ObjectId, asAura: AsAura): GameState {
  if (state.objects[id] === undefined) return state;
  const changes: readonly ContinuousChange[] = [
    { kind: 'setTypes', types: ['enchantment'], subtypes: ['Aura'] },
    { kind: 'loseAllAbilities' },
    { kind: 'grantKeyword', keyword: asAura.enchant },
    ...asAura.abilities.map((ability): ContinuousChange => ({ kind: 'grantAbility', ability })),
  ];
  let next = state;
  for (const change of changes) {
    const [stamp, stamped] = allocateTimestamp(next);
    next = {
      ...stamped,
      continuousEffects: [
        ...stamped.continuousEffects,
        { id: `ce${stamp}`, timestamp: stamp, objects: [id], until: 'permanent', change },
      ],
    };
  }
  return next;
}
