/**
 * Effect rules of the mana a player of the controller's choice gets (Victory Chimes, Spectral Searchlight): "A player of your choice adds {C}." and "Choose a player. That player adds one
 * mana of any color they choose." The engine's `addMana` of a mana ability whose `toChosenPlayer` is set (`lower/activated.ts`); read nowhere else (a spell or a triggered ability
 * that gives mana to a player is not a mana ability, and the effect lowering refuses the flag).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrFlag, IrManaSpec } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const flag = (rule: string, span: { start: number; end: number }): IrFlag => ({
  kind: 'flag',
  value: true,
  span,
  rule,
});

/**
 * `effect.chosen-player-adds-fixed-mana`: "a player of your choice adds {C}" (Victory Chimes; CR 605.1a, 106.4, 608.2d): the controller chooses a player as the ability is activated and the
 * mana goes to that player's pool. A fixed run of mana symbols. Not read: "target player adds {C}", "each player adds {C}", "an opponent of your choice adds {C}", a choice of colors, "for
 * each", words after it.
 */
export const EFFECT_CHOSEN_PLAYER_ADDS_FIXED_MANA = defineRule<Clauses>({
  id: 'effect.chosen-player-adds-fixed-mana',
  family: 'effect',
  leading: ['a'],
  cites: [
    'CR 605.1a (Mana Abilities)',
    'CR 106.4 (Mana)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['a player of your choice adds {C}', 'A player of your choice adds {C}{C}'],
  rejects: [
    'target player adds {C}',
    'each player adds {C}',
    'an opponent of your choice adds {C}',
    'a player of your choice adds {C} or {G}',
    'a player of your choice adds {C} for each creature you control',
    'a player of your choice adds one mana of any color',
    'a player of your choice add {C}',
    'a player of your choice adds {C} and draws a card',
    'a player adds {C}',
  ],
  parse: single(
    'effect.chosen-player-adds-fixed-mana',
    sequence(
      literal('a player of your choice adds '),
      spanned(map(pattern(/(?:\{[WUBRGC]\})+(?![\p{L}\p{N}{])/iu), (m) => m[0])),
      pattern(/(?=\.|$)/u),
    ),
    ([, symbols]) => ({
      verb: 'addMana',
      args: {
        mana: {
          kind: 'manaSpec',
          what: {
            kind: 'symbols',
            symbols: [...symbols.value.matchAll(/\{([WUBRGC])\}/gi)].map((s) =>
              (s[1] ?? '').toUpperCase(),
            ),
          } as IrManaSpec['what'],
          span: symbols.span,
          rule: 'effect.chosen-player-adds-fixed-mana',
        },
        forChosenPlayer: flag('effect.chosen-player-adds-fixed-mana', symbols.span),
      },
    }),
  ),
});

/**
 * `effect.choose-a-player`: "choose a player" (Spectral Searchlight; CR 608.2d, 102.1): the controller chooses any player still in the game. Only the first sentence of a mana ability whose
 * next sentence is `effect.that-player-adds-any-color` is read (`lower/activated.ts` folds the two); nowhere else has the engine a public choice of any player. Not read: "choose an
 * opponent", "choose a player at random", "choose two players", "choose a player with the most life", words after it.
 */
export const EFFECT_CHOOSE_A_PLAYER = defineRule<Clauses>({
  id: 'effect.choose-a-player',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 102.1 (Players)'],
  examples: ['choose a player', 'Choose a player'],
  rejects: [
    'choose an opponent',
    'choose a player at random',
    'choose two players',
    'choose a player with the most life',
    'choose a player and draw a card',
    'choose target player',
    'chooses a player',
    'choose a player who controls a creature',
  ],
  parse: single(
    'effect.choose-a-player',
    spanned(
      pattern(new RegExp(`choose a player${BOUNDARY}(?! at random| with | who | and)`, 'iu')),
    ),
    () => ({ verb: 'chooseAPlayer', args: {} }),
  ),
});

/**
 * `effect.that-player-adds-any-color`: "that player adds one mana of any color they choose" (Spectral Searchlight; CR 605.1a, 106.1b, 608.2d): the player the sentence before it chose gets one
 * mana of a color they choose themselves. The engine's `addMana` of a mana ability whose `toChosenPlayer` is set. Not read: "that player adds {C}", "two mana", "any one color", no "they
 * choose" (the controller would choose), "may", words after it.
 */
export const EFFECT_THAT_PLAYER_ADDS_ANY_COLOR = defineRule<Clauses>({
  id: 'effect.that-player-adds-any-color',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 605.1a (Mana Abilities)',
    'CR 106.1b (Mana)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'that player adds one mana of any color they choose',
    'That player adds one mana of any color they choose',
  ],
  rejects: [
    'that player adds {C}',
    'that player adds two mana of any color they choose',
    'that player adds one mana of any color',
    'that player adds one mana of any color you choose',
    'that player may add one mana of any color they choose',
    'that player adds one mana of any color they choose and draws a card',
    'those players add one mana of any color they choose',
    'target player adds one mana of any color they choose',
  ],
  parse: single(
    'effect.that-player-adds-any-color',
    spanned(
      pattern(new RegExp(`that player adds one mana of any color they choose${BOUNDARY}`, 'iu')),
    ),
    (span) => ({
      verb: 'addMana',
      args: {
        mana: {
          kind: 'manaSpec',
          what: { kind: 'anyColor' },
          span: span.span,
          rule: 'effect.that-player-adds-any-color',
        },
        forChosenPlayer: flag('effect.that-player-adds-any-color', span.span),
        afterChoice: flag('effect.that-player-adds-any-color', span.span),
      },
    }),
  ),
});

export const MANA_CHOSEN_PLAYER_EFFECT_RULES = [
  EFFECT_CHOSEN_PLAYER_ADDS_FIXED_MANA,
  EFFECT_CHOOSE_A_PLAYER,
  EFFECT_THAT_PLAYER_ADDS_ANY_COLOR,
];
