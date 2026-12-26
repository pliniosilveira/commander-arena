/** Lowerings of "Target player adds two mana of any one color. The next spell they cast this turn has cascade." (Bigger on the Inside). */
import type { Effect, ManaColor } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const COLORS: readonly (readonly [ManaColor, string])[] = [
  ['W', 'white'],
  ['U', 'blue'],
  ['B', 'black'],
  ['R', 'red'],
  ['G', 'green'],
];

/** The player picks one color and adds that much of it: a `chooseOne` the target player answers. */
const ADD_ANY_ONE_COLOR: Lowering<IrClause, Effects> = {
  head: 'addAnyOneColorToPlayer',
  id: 'lower.add-any-one-color-to-player',
  needs: ['effect:chooseOne', 'effect:addMana', 'selector:target'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    const quantity = arg(clause, 'quantity');
    if (who?.kind !== 'noun' || who.det !== 'target' || quantity?.kind !== 'number') {
      return failure(clause);
    }
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    const options = COLORS.map(([color, label]) => ({
      label,
      effect: {
        kind: 'addMana',
        mana: { kind: 'fixed', mana: Array.from({ length: quantity.value }, () => color) },
        player: player.value,
      } as Effect,
    }));
    return {
      ok: true,
      value: [{ kind: 'chooseOne', options, chooser: player.value }],
      rule: clause.rule,
    };
  },
};

/** "They" is the one player the ability targets; without exactly one there is nobody to name. */
const THEIR_NEXT_SPELL_CASCADE: Lowering<IrClause, Effects> = {
  head: 'theirNextSpellCascade',
  id: 'lower.their-next-spell-cascade',
  needs: ['effect:nextSpellModifier', 'selector:target'],
  lower(clause, ctx) {
    const players = ctx.targets.filter((t) => t.what.kind === 'player');
    const only = players[0];
    if (only === undefined || players.length !== 1) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'nextSpellModifier',
          player: { kind: 'target', id: only.id },
          spells: {},
          grants: 'cascade',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const THEIR_NEXT_SPELL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ADD_ANY_ONE_COLOR,
  THEIR_NEXT_SPELL_CASCADE,
];
