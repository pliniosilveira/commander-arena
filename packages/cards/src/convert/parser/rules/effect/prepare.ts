import { literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

export const PREPARE_EFFECT_RULES = [
  defineRule<Clauses>({
    id: 'effect.become-prepared',
    family: 'effect',
    leading: ['~'],
    cites: ['CR 722.3a (Preparation Cards)'],
    examples: ['~ becomes prepared'],
    rejects: ['~ becomes unprepared', 'target creature becomes prepared'],
    parse: (ctx, pos) =>
      map(spanned(literal('~ becomes prepared')), ({ span }) => [
        makeClause('effect.become-prepared', 'prepare', {}, span),
      ])(ctx, pos),
  }),
  defineRule<Clauses>({
    id: 'effect.delayed-combat-prepare',
    family: 'effect',
    leading: ['whenever'],
    cites: ['CR 603.7 (Handling Triggered Abilities)', 'CR 722.3a (Preparation Cards)'],
    examples: [
      'Whenever that creature deals combat damage to a player this combat, ~ becomes prepared',
    ],
    rejects: ['Whenever that creature deals damage to a player this combat, ~ becomes prepared'],
    parse: (ctx, pos) =>
      map(
        spanned(
          sequence(
            literal('whenever '),
            family<IrNoun>('noun', { only: ['noun.that-object'] }),
            pattern(
              / deals combat damage to a player this combat, ~ becomes prepared(?![\p{L}\p{N}])/iu,
            ),
          ),
        ),
        ({ value, span }) => [
          makeClause(
            'effect.delayed-combat-prepare',
            'delayedCombatPrepare',
            { objects: value[1] },
            span,
          ),
        ],
      )(ctx, pos),
  }),
  /**
   * `effect.delayed-combat-flicker`: "Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield under its owner's control."
   * (Long River Lurker; CR 603.7, 603.7c, 510.2, 514.2, 400.7): a delayed triggered ability about the creature an earlier instruction named, that triggers each time it deals combat
   * damage to anything until the end of the turn; its controller may flicker it. The creature that comes back is a new object the ability is no longer about (CR 400.7, 603.7c).
   * Not read: "to a player", "this combat", another effect, "under your control".
   */
  defineRule<Clauses>({
    id: 'effect.delayed-combat-flicker',
    family: 'effect',
    leading: ['whenever'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 510.2 (Combat Damage Step)',
      'CR 400.7 (General)',
    ],
    examples: [
      "Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield under its owner's control",
    ],
    rejects: [
      "Whenever that creature deals combat damage to a player this turn, you may exile it. If you do, return it to the battlefield under its owner's control",
      "Whenever that creature deals combat damage this combat, you may exile it. If you do, return it to the battlefield under its owner's control",
      'Whenever that creature deals combat damage this turn, you may exile it. If you do, return it to the battlefield under your control',
      'Whenever that creature deals combat damage this turn, you may exile it',
    ],
    parse: (ctx, pos) =>
      map(
        spanned(
          sequence(
            literal('whenever '),
            family<IrNoun>('noun', { only: ['noun.that-object'] }),
            pattern(
              / deals combat damage this turn, you may exile it\. if you do, return it to the battlefield under its owner['’]s control(?![\p{L}\p{N}])/iu,
            ),
          ),
        ),
        ({ value, span }) => [
          makeClause(
            'effect.delayed-combat-flicker',
            'delayedCombatFlicker',
            { objects: value[1] },
            span,
          ),
        ],
      )(ctx, pos),
  }),
  defineRule<Clauses>({
    id: 'effect.create-per-opponent',
    family: 'effect',
    leading: ['for'],
    cites: ['CR 111.2 (Tokens)', 'CR 608.2c (Resolving Spells and Abilities)'],
    examples: [
      'For each opponent, you create a 1/1 black and green Pest creature token with "When ~ dies, you gain 1 life."',
    ],
    rejects: ['For each opponent, that player creates a Treasure token'],
    parse: (ctx, pos) =>
      map(
        spanned(sequence(literal('for each opponent, you create '), family<IrToken>('token'))),
        ({ value, span }) => [
          makeClause('effect.create-per-opponent', 'createPerOpponent', { token: value[1] }, span),
        ],
      )(ctx, pos),
  }),
];
