/**
 * Effect rules of the Power Hungry precon (issue 241): Reincarnation, Capricious Efreet and Widespread Panic.
 */
import { literal, map, pattern, refuseAt, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const END = '(?![\\p{L}\\p{N}])';

const TARGET = family<IrNoun>('noun', { only: ['noun.target-permanent'] });

const targetCreature = refuseAt(
  TARGET,
  (n) =>
    !n.plural &&
    !n.upTo &&
    n.count === undefined &&
    n.det === 'target' &&
    n.filter.anyOf === undefined &&
    n.filter.types?.length === 1 &&
    n.filter.types[0] === 'creature',
  (_n, _ctx, start) => start,
);

/**
 * `effect.choose-target-dies-return-from-owner`: "choose target creature. When that creature dies this turn, return a creature card from its owner's graveyard to the battlefield
 * under the control of that creature's owner" (Reincarnation; CR 603.7, 603.7c, 608.2d, 110.2a: the card is chosen as the delayed ability resolves, not targeted). The two
 * sentences are one instruction (`segment-power-hungry.ts`). Not read: another card type, "up to", your own graveyard, another zone, "your control".
 */
export const EFFECT_CHOOSE_TARGET_DIES_RETURN_FROM_OWNER = defineRule<Clauses>({
  id: 'effect.choose-target-dies-return-from-owner',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "choose target creature. when that creature dies this turn, return a creature card from its owner's graveyard to the battlefield under the control of that creature's owner",
  ],
  rejects: [
    'choose target creature',
    "choose target creature. when that creature dies this turn, return a creature card from your graveyard to the battlefield under the control of that creature's owner",
    "choose target creature. when that creature dies this turn, return a creature card from its owner's graveyard to the battlefield under your control",
    "choose target creature. when that creature dies this turn, return a card from its owner's graveyard to the battlefield under the control of that creature's owner",
    "choose target creature. when that creature dies, return a creature card from its owner's graveyard to the battlefield under the control of that creature's owner",
  ],
  parse: single(
    'effect.choose-target-dies-return-from-owner',
    sequence(
      literal('choose '),
      targetCreature,
      pattern(
        new RegExp(
          `\\. when that creature dies this turn, return a creature card from its owner['’]s graveyard to the battlefield under the control of that creature['’]s owner${END}`,
          'iu',
        ),
      ),
    ),
    ([, objects]) => ({ verb: 'delayedDiesReturnFromOwner', args: { objects } }),
  ),
});

/** "target nonland permanent you control": one target permanent of your own. */
const mine = refuseAt(
  TARGET,
  (n) => n.det === 'target' && !n.plural && !n.upTo && n.filter.controller === 'you',
  (_n, _ctx, start) => start,
);
/** "up to two target nonland permanents you don't control". */
const theirs = refuseAt(
  TARGET,
  (n) => n.det === 'target' && n.upTo === true && n.filter.controller === 'opponent',
  (_n, _ctx, start) => start,
);

/**
 * `effect.choose-targets-destroy-at-random`: "choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy one of them at random"
 * (Capricious Efreet; CR 115.1, 601.2c, 608.2b, 701.8: the pick is made as the ability resolves, among the targets still legal). The engine's `destroy` with `oneAtRandomWith`.
 */
export const EFFECT_CHOOSE_TARGETS_DESTROY_AT_RANDOM = defineRule<Clauses>({
  id: 'effect.choose-targets-destroy-at-random',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 115.1 (Targets)', 'CR 608.2b (Resolving Spells and Abilities)', 'CR 701.8 (Destroy)'],
  examples: [
    "choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy one of them at random",
  ],
  rejects: [
    "choose target nonland permanent you control and up to two target nonland permanents you don't control",
    "choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy one of them",
    "choose target nonland permanent you control and up to two target nonland permanents you don't control. Destroy two of them at random",
    "choose target nonland permanent you control and target nonland permanent you don't control. Destroy one of them at random",
    'choose target nonland permanent you control and up to two target nonland permanents you control. Destroy one of them at random',
    "choose up to two target nonland permanents you don't control. Destroy one of them at random",
  ],
  parse: single(
    'effect.choose-targets-destroy-at-random',
    sequence(
      literal('choose '),
      mine,
      literal(' and '),
      theirs,
      pattern(new RegExp(`\\. destroy one of them at random${END}`, 'iu')),
    ),
    ([, objects, , others]) => ({ verb: 'destroyOneAtRandom', args: { objects, others } }),
  ),
});

/**
 * `effect.that-player-puts-hand-card-on-top`: "that player puts a card from their hand on top of their library" (Widespread Panic; CR 401.4): the player the trigger is about
 * chooses one card of their hand. The engine's `putFromHandOnTop` with `player`. Not read: a count, another subject, "your".
 */
export const EFFECT_THAT_PLAYER_PUTS_HAND_CARD_ON_TOP = defineRule<Clauses>({
  id: 'effect.that-player-puts-hand-card-on-top',
  family: 'effect',
  leading: ['that'],
  cites: ['CR 401.4 (Library)'],
  examples: ['that player puts a card from their hand on top of their library'],
  rejects: [
    'that player puts a card from their hand on the bottom of their library',
    'that player puts two cards from their hand on top of their library',
    'each player puts a card from their hand on top of their library',
    'that player puts a card from their graveyard on top of their library',
  ],
  parse: single(
    'effect.that-player-puts-hand-card-on-top',
    map(
      pattern(
        new RegExp(`that player puts a card from their hand on top of their library${END}`, 'iu'),
      ),
      () => null,
    ),
    () => ({ verb: 'thatPlayerPutsHandOnTop', args: {} }),
  ),
});

export const POWER_HUNGRY_EFFECT_RULES = [
  EFFECT_CHOOSE_TARGET_DIES_RETURN_FROM_OWNER,
  EFFECT_CHOOSE_TARGETS_DESTROY_AT_RANDOM,
  EFFECT_THAT_PLAYER_PUTS_HAND_CARD_ON_TOP,
].map(quietly);
