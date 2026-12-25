/**
 * Effect rule of the mana the player of a trigger adds (Blinkmoth Urn): "that player adds {C} for each artifact they control". The lowering is in `lower/mana-that-player.ts`.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { FOR_EACH_TAIL } from '../amount/scaled';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const manaOf = (
  symbols: { value: string; span: { start: number; end: number } },
  rule: string,
) => ({
  kind: 'manaSpec' as const,
  what: {
    kind: 'symbols' as const,
    symbols: [...symbols.value.matchAll(/\{([WUBRGC])\}/gi)].map((s) => (s[1] ?? '').toUpperCase()),
  },
  span: symbols.span,
  rule,
});

/**
 * `effect.that-player-adds-mana-for-each`: "that player adds {C} for each artifact they control" (Blinkmoth Urn; CR 106.1, 106.4, 603.2, 608.2c): the player the trigger is about adds the
 * fixed mana once for each of a count, read as the ability resolves; "they" in the count is that same player. The ability is a triggered one that uses the stack, not a mana ability
 * (CR 605.1b), so the engine's `addMana` with the player the trigger names and a `times` amount. Not read: a color choice, another subject (target, each, you), "may", words after
 * the count, a count that names no player ("for each artifact you control" would count the controller's).
 */
export const EFFECT_THAT_PLAYER_ADDS_MANA_FOR_EACH = defineRule<Clauses>({
  id: 'effect.that-player-adds-mana-for-each',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 106.4 (Mana)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'that player adds {C} for each artifact they control',
    'That player adds {G}{G} for each creature they control',
  ],
  rejects: [
    'that player adds {C}',
    'that player adds {C} for each artifact',
    'that player adds {C} for each artifact they control and draws a card',
    'that player adds one mana of any color for each artifact they control',
    'that player may add {C} for each artifact they control',
    'target player adds {C} for each artifact they control',
    'each player adds {C} for each artifact they control',
    'you add {C} for each artifact you control',
    'that player adds for each artifact they control',
  ],
  parse: single(
    'effect.that-player-adds-mana-for-each',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' adds '),
      spanned(map(pattern(/(?:\{[WUBRGC]\})+(?![\p{L}\p{N}{])/iu), (m) => m[0])),
      (ctx, pos) => {
        const r = FOR_EACH_TAIL(ctx, pos);
        if (!r.ok) return r;
        return /^(?:$|\.)/.test(ctx.text.slice(r.pos)) ? r : fail(ctx, pos);
      },
    ),
    ([player, , symbols, each]) => ({
      verb: 'playerAddsManaForEach',
      args: {
        player,
        mana: manaOf(symbols, 'effect.that-player-adds-mana-for-each'),
        times: each,
      },
    }),
  ),
});

/**
 * `effect.that-player-adds-mana`: "that player adds {G}{G}" (Magus of the Vineyard; CR 106.1, 106.4, 603.2, 608.2c): the player the trigger is about adds the fixed mana. A triggered
 * ability that uses the stack (CR 605.1b). Not read: a color choice, "may", another subject, words after the symbols (a count is `effect.that-player-adds-mana-for-each`).
 */
export const EFFECT_THAT_PLAYER_ADDS_MANA = defineRule<Clauses>({
  id: 'effect.that-player-adds-mana',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 106.4 (Mana)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['that player adds {G}{G}', 'That player adds {C}'],
  rejects: [
    'that player adds {C} for each artifact they control',
    'that player adds {G}{G} and draws a card',
    'that player adds one mana of any color',
    'that player may add {G}{G}',
    'target player adds {G}{G}',
    'each player adds {G}{G}',
    'you add {G}{G}',
    'that player adds',
  ],
  parse: single(
    'effect.that-player-adds-mana',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' adds '),
      spanned(map(pattern(/(?:\{[WUBRGC]\})+(?![\p{L}\p{N}{])/iu), (m) => m[0])),
      (ctx, pos) =>
        /^(?:$|\.)/.test(ctx.text.slice(pos)) ? { ok: true, value: null, pos } : fail(ctx, pos),
    ),
    ([player, , symbols]) => ({
      verb: 'playerAddsManaForEach',
      args: { player, mana: manaOf(symbols, 'effect.that-player-adds-mana') },
    }),
  ),
});

export const MANA_THAT_PLAYER_EFFECT_RULES = [
  EFFECT_THAT_PLAYER_ADDS_MANA_FOR_EACH,
  EFFECT_THAT_PLAYER_ADDS_MANA,
];
