/**
 * Lowering of the die roll (D-271, CR 706): "roll a four-sided die" is the engine's `rollDie`. The sentences after it that read the result are
 * conditional sentences, whose condition `condition.die-result` the lowering of conditions checks against the sides this lowering records.
 */
import type { Effect } from '@commander-arena/engine';
import { type IrClause, isIrAmount } from '../ir/types';
import { lowerAmount } from './amounts';
import { amountArg, type Effects, eachObject, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import { missingFeatures } from './features';
import type { Lowering } from './types';

/**
 * `roll`: one die of N sides (CR 706.1, 706.1a). The engine rolls for the controller; a roll that carries a "you may", a condition or a duration is not
 * lowered (the generic gate of `lowerClause`), and a second roll in the same text is refused: "the result" would then name one of two rolls, which the text
 * does not say (CR 706.3b: one ability, one roll and what its result does).
 */
export const ROLL: Lowering<IrClause, Effects> = {
  head: 'roll',
  id: 'lower.roll-die',
  needs: ['effect:rollDie'],
  lower: (clause, ctx) => {
    const sides = clause.args.sides;
    if (sides?.kind !== 'number' || ctx.dieSides !== null) return failure(clause);
    // "Roll two d12 and choose one result" (Reckless Endeavor, CR 706.3): two dice, one result chosen; "that result" and "the other result" are read after it.
    const dice = clause.args.dice;
    if (dice !== undefined) {
      if (dice.kind !== 'number' || dice.value !== 2) return failure(clause);
      // "Roll two d20 and ignore the lower roll" (Berserker's Frenzy, CR 706.6): the one roll kept is the result; there is no choice to make.
      if (clause.args.ignoreLower !== undefined) {
        ctx.dieSides = sides.value;
        return {
          ok: true,
          value: [{ kind: 'rollDie', sides: sides.value, ignoreLowest: true }],
          rule: clause.rule,
        };
      }
      ctx.dieSides = sides.value;
      ctx.twoDice = true;
      return {
        ok: true,
        value: [{ kind: 'rollDie', sides: sides.value, count: 2 }],
        rule: clause.rule,
      };
    }
    // "Roll a d20 and add the toughness of the creature you sacrificed this way" (Danse Macabre, CR 706.2): the result is the natural result plus the amount.
    const plus = clause.args.plus;
    if (plus !== undefined) {
      if (!isIrAmount(plus)) return failure(clause);
      const amount = lowerAmount(plus, ctx, clause.rule);
      if (!amount.ok) return amount;
      ctx.dieSides = sides.value;
      ctx.dieModified = true;
      return {
        ok: true,
        value: [{ kind: 'rollDie', sides: sides.value, plus: amount.value }],
        rule: clause.rule,
      };
    }
    ctx.dieSides = sides.value;
    return { ok: true, value: [{ kind: 'rollDie', sides: sides.value }], rule: clause.rule };
  },
};

/**
 * `eachPlayerRollsBarHighest`: "each player rolls a d20. If one or more opponents had the highest result, ~ can't attack those players or planeswalkers they control this combat" (CR 706.2,
 * 508.1a): the engine's node of the creature of the ability. It sets no result the later sentences could read, so it is not a roll for `ctx.dieSides`.
 */
export const EACH_PLAYER_ROLLS_BAR_HIGHEST: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRollsBarHighest',
  id: 'lower.each-player-rolls-bar-highest',
  needs: ['effect:eachPlayerRollsBarHighest'],
  lower: (clause) => {
    const sides = clause.args.sides;
    if (sides?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'eachPlayerRollsBarHighest', sides: sides.value, creature: { kind: 'this' } },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `clash`: "clash with an opponent" (CR 701.30b), the engine's `clash`. One clash in a text: "if you win" would otherwise name one of two (as for the roll).
 */
export const CLASH: Lowering<IrClause, Effects> = {
  head: 'clash',
  id: 'lower.clash',
  needs: ['effect:clash'],
  lower: (clause, ctx) => {
    if (ctx.clashed) return failure(clause);
    ctx.clashed = true;
    return { ok: true, value: [{ kind: 'clash' }], rule: clause.rule };
  },
};

/** `clashCreaturesHeld` (Pollen Lullaby, CR 502.3): "that player" is the opponent of the clash before it. */
export const CLASH_CREATURES_HELD: Lowering<IrClause, Effects> = {
  head: 'clashCreaturesHeld',
  id: 'lower.clash-creatures-held',
  needs: ['effect:creaturesDontUntap'],
  lower: (clause, ctx) =>
    ctx.clashed
      ? {
          ok: true,
          value: [{ kind: 'creaturesDontUntap', player: 'clashOpponent' }],
          rule: clause.rule,
        }
      : failure(clause),
};

/**
 * `nextMainColorlessByValue` (Scattering Stroke, CR 603.7, 202.3): the engine's `delayedTrigger` at the controller's next main phase, of a `may` `addMana` of {C} once for each of the
 * countered spell's mana value, which the engine reads as the ability is created.
 */
export const NEXT_MAIN_COLORLESS_BY_VALUE: Lowering<IrClause, Effects> = {
  head: 'nextMainColorlessByValue',
  id: 'lower.next-main-colorless-by-value',
  needs: ['effect:delayedTrigger', 'effect:may', 'effect:addMana', 'amount:manaValueOf'],
  lower: (clause, ctx) => {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    const value = amount.value;
    if (typeof value !== 'object' || value.kind !== 'manaValueOf' || value.of.kind !== 'target') {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'nextMain', whose: 'you' },
          effect: {
            kind: 'may',
            effect: { kind: 'addMana', mana: { kind: 'fixed', mana: ['C'], times: value } },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `returnOrTopIfWon` (Whirlpool Whelm, CR 701.30d, 608.2c): after the clash, the creature goes to its owner's hand, or, when the clash was won, to the top of their library if the
 * controller so chooses (the engine's `chooseOne` of the two moves).
 */
export const RETURN_OR_TOP_IF_WON: Lowering<IrClause, Effects> = {
  head: 'returnOrTopIfWon',
  id: 'lower.return-or-top-if-won',
  needs: ['effect:moveToZone', 'effect:chooseOne', 'condition:clashWon'],
  lower: (clause, ctx) => {
    if (!ctx.clashed) return failure(clause);
    return eachObject(clause, ctx, (objects) => {
      const toHand: Effect = { kind: 'moveToZone', objects, to: 'hand' };
      return {
        kind: 'conditional',
        condition: { kind: 'clashWon' },
        effect: {
          kind: 'chooseOne',
          options: [
            {
              label: "the top of its owner's library",
              effect: { kind: 'moveToZone', objects, to: 'library', position: 'top' },
            },
            { label: "its owner's hand", effect: toHand },
          ],
        },
        else: toHand,
      };
    });
  },
};

/**
 * `drawsRepeatedByOpponent` (Trade Secrets, CR 608.2c): the engine's `repeatable` of the opponent's two cards, the caster's up to four and the opponent's `playersMay` to
 * `repeatProcess`. The target is the one opponent.
 */
export const DRAWS_REPEATED_BY_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'drawsRepeatedByOpponent',
  id: 'lower.draws-repeated-by-opponent',
  needs: ['effect:repeatable', 'effect:repeatProcess', 'effect:playersMay', 'effect:draw'],
  lower: (clause, ctx) => {
    if (ctx.targets.length > 0) return failure(clause);
    ctx.targets.push({ id: 't1', what: { kind: 'player', filter: 'opponent' } });
    const opponent = { kind: 'target', id: 't1' } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'repeatable',
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'draw', player: opponent, count: 2 },
              { kind: 'draw', player: { kind: 'you' }, count: 4, upTo: true },
              { kind: 'playersMay', players: opponent, effect: { kind: 'repeatProcess' } },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `flipCoinUntilLose`: "flip a coin until you lose a flip" (CR 705.2): the flip of `flipCoin`, done again while the controller wins it. The engine's `repeatWhile` of the flip.
 */
export const FLIP_COIN_UNTIL_LOSE: Lowering<IrClause, Effects> = {
  head: 'flipCoinUntilLose',
  id: 'lower.flip-coin-until-lose',
  needs: ['effect:chooseOne', 'effect:coinFlip', 'effect:repeatWhile', 'condition:coinFlipWon'],
  lower: (clause, ctx) => {
    ctx.flipped = true;
    ctx.flippedByOther = false;
    // CR 705.2 (Mirror March): "for each flip you won" counts the flips of this one.
    ctx.coinTallied = true;
    return {
      ok: true,
      value: [
        {
          kind: 'repeatWhile',
          effects: [
            {
              kind: 'chooseOne',
              options: [
                { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
                { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
              ],
            },
          ],
          condition: { kind: 'coinFlipWon' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `flipCoin`: "flip a coin" (CR 705.2): the controller calls heads or tails as it resolves, then the coin is flipped, and they win the flip when the call matches. The engine's
 * `chooseOne` of one `coinFlip` for each call, so the player is asked with the ordinary choice of an instruction.
 */
export const FLIP_COIN: Lowering<IrClause, Effects> = {
  head: 'flipCoin',
  id: 'lower.flip-coin',
  needs: ['effect:chooseOne', 'effect:coinFlip'],
  lower: (clause, ctx) => {
    ctx.flipped = true;
    ctx.flippedByOther = false;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: [
            { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
            { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "That player flips a coin" (Planar Chaos, CR 705.2): the player of the trigger ("that player") makes the call and flips: a `chooseOne` whose chooser is that player, with a `coinFlip` of
 * that player for each call. "If they lose the flip" after it reads that flip.
 */
export const THAT_PLAYER_FLIPS_COIN: Lowering<IrClause, Effects> = {
  head: 'thatPlayerFlipsCoin',
  id: 'lower.that-player-flips-coin',
  needs: ['effect:chooseOne', 'effect:coinFlip'],
  lower: (clause, ctx) => {
    if (ctx.thatPlayer === null) return failure(clause);
    const blocked = missingFeatures(ctx.thatPlayer.needs);
    if (blocked.length > 0) return failure(clause, blocked);
    const player = ctx.thatPlayer.selector;
    ctx.flipped = true;
    ctx.flippedByOther = true;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          chooser: player,
          options: [
            { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads', player } },
            { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails', player } },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `returnRowGroup`: "return those cards from your graveyard to the battlefield" in a row of a results table (Revivify, CR 706.3, 608.2c, 110.2a): the cards of the graveyard the row before it
 * moved all of (`ctx.dieRowGroup`), selected again as this row runs, since only one row runs; they enter under the control of the player who returns them. Refused anywhere else.
 */
export const RETURN_ROW_GROUP: Lowering<IrClause, Effects> = {
  head: 'returnRowGroup',
  id: 'lower.return-row-group',
  needs: ['effect:moveToZone', 'selector:each'],
  lower: (clause, ctx) => {
    const group = ctx.dieRowGroup;
    if (group === null || clause.args.battlefield?.kind !== 'flag') return failure(clause);
    const blocked = missingFeatures(['effect:moveToZone', 'selector:each']);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: group },
          to: 'battlefield',
          controller: 'you',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `flipCoinEachOpponent`: "flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player." (CR 705.2, 101.4): the
 * engine's `coinFlipPerOpponent`, with "that player" as `chosenPlayer` (the opponent the lost flip was for).
 */
export const FLIP_COIN_EACH_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'flipCoinEachOpponent',
  id: 'lower.flip-coin-each-opponent',
  needs: ['effect:coinFlipPerOpponent', 'effect:draw', 'effect:dealDamage'],
  lower: (clause) => {
    const { cards, damage } = clause.args;
    if (cards?.kind !== 'number' || damage?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'coinFlipPerOpponent',
          win: { kind: 'draw', player: { kind: 'you' }, count: cards.value },
          lose: { kind: 'dealDamage', amount: damage.value, to: { kind: 'chosenPlayer' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * `rollForCopyToken` (Delina, Wild Mage): the d20 table that makes the copy of the target and may be rolled again (CR 706.2, 706.3a). Each roll makes one token, tapped and attacking
 * (CR 508.4), not legendary, with the ability that exiles it at end of combat (CR 707.9b); on 15 or more the controller may run the whole again (the engine's `repeatable`).
 */
export const ROLL_FOR_COPY_TOKEN: Lowering<IrClause, Effects> = {
  head: 'rollForCopyToken',
  id: 'lower.roll-for-copy-token',
  needs: [
    'effect:rollDie',
    'effect:createToken',
    'effect:enterAttacking',
    'effect:repeatable',
    'effect:repeatProcess',
    'effect:playersMay',
  ],
  lower: (clause, ctx) => {
    const noun = clause.args.target;
    if (noun?.kind !== 'noun' || ctx.dieSides !== null) return failure(clause);
    const target = objectSelectorOf(noun, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    ctx.dieSides = 20;
    const effects: Effect[] = [
      { kind: 'rollDie', sides: 20 },
      {
        kind: 'createToken',
        token: {
          kind: 'copyOf',
          object: target.value,
          notLegendary: true,
          abilities: [
            {
              kind: 'triggered',
              trigger: { kind: 'step', step: 'combatEnd', whose: 'each' },
              effect: { kind: 'exile', objects: { kind: 'this' } },
            },
          ],
        },
        count: 1,
        tapped: true,
      },
      { kind: 'enterAttacking', objects: { kind: 'moved' } },
      {
        kind: 'conditional',
        condition: { kind: 'dieResult', compare: { cmp: 'atLeast', value: 15 } },
        effect: { kind: 'playersMay', players: { kind: 'you' }, effect: { kind: 'repeatProcess' } },
      },
    ];
    return {
      ok: true,
      value: [{ kind: 'repeatable', effect: { kind: 'sequence', effects } }],
      rule: clause.rule,
    };
  },
};

export const ARDEN_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ROLL_FOR_COPY_TOKEN,
  ROLL,
  RETURN_ROW_GROUP,
  EACH_PLAYER_ROLLS_BAR_HIGHEST,
  CLASH,
  DRAWS_REPEATED_BY_OPPONENT,
  NEXT_MAIN_COLORLESS_BY_VALUE,
  CLASH_CREATURES_HELD,
  RETURN_OR_TOP_IF_WON,
  FLIP_COIN_EACH_OPPONENT,
  FLIP_COIN,
  FLIP_COIN_UNTIL_LOSE,
  THAT_PLAYER_FLIPS_COIN,
];

/** The features the lowerings of this file and its conditions name, for the dimension test. */
export const ARDEN_NEEDS = [
  'effect:rollDie',
  'effect:createToken',
  'effect:enterAttacking',
  'effect:repeatable',
  'effect:repeatProcess',
  'effect:playersMay',
  'effect:eachPlayerRollsBarHighest',
  'effect:clash',
  'effect:coinFlipPerOpponent',
  'effect:coinFlip',
  'effect:repeatWhile',
  'effect:chooseOne',
  'trigger:winsCoinFlip',
  'condition:clashWon',
  'condition:coinFlipWon',
  'condition:dieResult',
  'condition:thisInYourGraveyard',
  'ability:functionsInGraveyard',
] as const;
