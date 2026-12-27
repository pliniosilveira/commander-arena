/**
 * `effect.destroy-all-of-chosen-kind`: "Choose artifact or enchantment. Destroy all permanents of the chosen type." (Season of Gathering; CR 608.2d, 701.8): the controller chooses one
 * of the two as the spell resolves, and every permanent of that type is destroyed. Lowered to a `chooseOne` of the two destructions.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.destroy-all-of-chosen-kind';

export const EFFECT_DESTROY_ALL_OF_CHOSEN_KIND = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.8a (Destroy)'],
  examples: ['Choose artifact or enchantment. Destroy all permanents of the chosen type'],
  rejects: [
    'Choose artifact or enchantment',
    'Choose artifact or creature. Destroy all permanents of the chosen type',
    'Choose artifact or enchantment. Exile all permanents of the chosen type',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /choose artifact or enchantment\. destroy all permanents of the chosen type(?=\.?$)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'destroyAllOfChosenKind', {}, r.value.span)],
      pos: r.pos,
    };
  },
});
