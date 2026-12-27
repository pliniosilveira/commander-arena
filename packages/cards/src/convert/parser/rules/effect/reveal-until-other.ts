/**
 * Effect rules of the Multiverse Reforged deck (issue 81): the reveals of another player's library (CR 701.20, 401.4), Jhoira, Weatherlight Corsair and Proteus Staff.
 */
import { choice, literal, map, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.player-reveals-until-you-put`: "target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under
 * your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order" (CR 701.20, 401.4,
 * 110.2a, 119.3): three sentences that `splitSentences` keeps together. The engine's `revealUntil` of the library of that player (`from`) that leaves the card found where it is, the
 * `moveToZone` of that card onto the battlefield under the controller's control (an Aura it could be asks what it enchants, CR 303.4f), and the life lost. Not read: another player,
 * another place, another life amount, the rest in another order.
 */
export const EFFECT_PLAYER_REVEALS_UNTIL_YOU_PUT = defineRule<Clauses>({
  id: 'effect.player-reveals-until-you-put',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 401.4 (Library)',
    'CR 110.2a (Permanents)',
    'CR 119.3 (Life)',
    'CR 303.4f (Auras)',
  ],
  examples: [
    "target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order",
    "target opponent reveals cards from the top of their library until they reveal a creature card. You put that card onto the battlefield under your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order",
  ],
  rejects: [
    'target opponent reveals cards from the top of their library until they reveal a historic permanent card',
    "target player reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order",
    "target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card into your hand and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in a random order",
    'target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under your control and lose 2 life. That player puts the rest of the revealed cards on the bottom of their library in a random order',
    "target opponent reveals cards from the top of their library until they reveal a historic permanent card. You put that card onto the battlefield under your control and lose life equal to that permanent's mana value. That player puts the rest of the revealed cards on the bottom of their library in any order",
  ],
  parse: single(
    'effect.player-reveals-until-you-put',
    sequence(
      // "Target opponent" only: the target of the ability is one opponent.
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && noun.filter.player === 'opponent',
      ),
      literal(' reveals cards from the top of their library until they reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal(
        ". you put that card onto the battlefield under your control and lose life equal to that permanent's mana value. that player puts the rest of the revealed cards on the bottom of their library in a random order",
      ),
    ),
    ([player, , card]) => ({
      verb: 'revealUntilTakeAndLoseLife',
      args: { player, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

/**
 * `effect.controller-reveals-until-puts`: "that creature's controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the
 * battlefield and the rest on the bottom of their library in any order" (CR 701.20, 401.4, 110.2a, 608.2h: the controller of the creature an earlier instruction named, as it last was). The
 * engine's `revealUntil` of that player's library, the card put under that player's control and the owner of the library choosing the order of the rest. "Its controller reveals ... a
 * permanent card that shares a card type with that permanent. They put that card onto the battlefield and the rest ... in a random order" (Wild Magic Surge) is the same with the card types of
 * the one target and the rest shuffled to the bottom. Not read: another player, another place.
 */
export const EFFECT_CONTROLLER_REVEALS_UNTIL_PUTS = defineRule<Clauses>({
  id: 'effect.controller-reveals-until-puts',
  family: 'effect',
  leading: ['that', 'its'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 205.2a (Card Types)',
    'CR 401.4 (Library)',
    'CR 110.2a (Permanents)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'that creature’s controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield and the rest on the bottom of their library in any order',
    'its controller reveals cards from the top of their library until they reveal a permanent card that shares a card type with that permanent. They put that card onto the battlefield and the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'its controller reveals cards from the top of their library until they reveal a permanent card that shares a card type with that permanent. They put that card into their hand and the rest on the bottom of their library in a random order',
    'that creature’s controller reveals cards from the top of their library until they reveal a creature card',
    'that creature’s controller reveals cards from the top of their library until they reveal a creature card. The player puts that card into their hand and the rest on the bottom of their library in any order',
    'that creature’s controller reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield and the rest on the bottom of their library in a random order',
    'that player reveals cards from the top of their library until they reveal a creature card. The player puts that card onto the battlefield and the rest on the bottom of their library in any order',
  ],
  parse: single(
    'effect.controller-reveals-until-puts',
    sequence(
      family<IrNoun>('noun', { only: ['noun.its-controller'] }),
      literal(' reveals cards from the top of their library until they reveal '),
      choice(
        family<IrNoun>('noun', { only: ['noun.library-card-shares-type-with-that-permanent'] }),
        family<IrNoun>('noun', { only: ['noun.library-card'] }),
      ),
      choice(
        map(
          literal(
            '. the player puts that card onto the battlefield and the rest on the bottom of their library in any order',
          ),
          () => false,
        ),
        map(
          literal(
            '. they put that card onto the battlefield and the rest on the bottom of their library in a random order',
          ),
          () => true,
        ),
      ),
    ),
    ([player, , card, random]) => ({
      verb: 'revealUntilPutsOwn',
      args: {
        player,
        card: { ...card, upTo: false, plural: false },
        ...(random ? { random: { kind: 'number' as const, value: 1, span: player.span } } : {}),
      },
    }),
  ),
});

/**
 * `effect.that-player-reveals-until-you-put-rest-graveyard`: "that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under
 * your control. That player puts the rest of the revealed cards into their graveyard" (Curse of Unbinding, CR 701.20, 404.1, 110.2a): three sentences that `splitSentences` keeps together
 * (`segment-reveal-until.ts`). The engine's `revealUntil` of the library of the player of the event (`triggerPlayer`), the card found put onto the battlefield under the controller's
 * control and the rest into the graveyard of their owner. Not read: another player, another place for the card or for the rest, a card put under another player's control.
 */
export const EFFECT_THAT_PLAYER_REVEALS_UNTIL_YOU_PUT_REST_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.that-player-reveals-until-you-put-rest-graveyard',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 404.1 (Graveyard)',
    'CR 110.2a (Permanents)',
    'CR 603.2b (Handling Triggered Abilities)',
  ],
  examples: [
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard',
    'that player reveals cards from the top of their library until they reveal a land card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard',
  ],
  rejects: [
    'that player reveals cards from the top of their library until they reveal a creature card',
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control',
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card into your hand. That player puts the rest of the revealed cards into their graveyard',
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield. That player puts the rest of the revealed cards into their graveyard',
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards on the bottom of their library',
    'that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. You put the rest of the revealed cards into your graveyard',
    'each player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard',
    'that creature’s controller reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard',
  ],
  parse: single(
    'effect.that-player-reveals-until-you-put-rest-graveyard',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' reveals cards from the top of their library until they reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal(
        '. put that card onto the battlefield under your control. that player puts the rest of the revealed cards into their graveyard',
      ),
    ),
    ([player, , card]) => ({
      verb: 'revealUntilThatPlayerPutsRestGraveyard',
      args: { player, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

/**
 * `effect.self-owner-shuffles-reveals-until-named`: "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is
 * revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard" (CR 701.24, 701.20, 400.7, 108.3, 110.2a, 404.1): three sentences that
 * `splitSentences` keeps together (`segment-reveal-until.ts`). The permanent with the ability goes into its owner's library, which that owner shuffles; if it did, the owner reveals cards
 * from the top of that library until a card with the card's own name is revealed, puts that card onto the battlefield under their control and the other cards revealed into their graveyard.
 * Not read: another subject than the owner of the permanent itself, another place for the card or for the other cards, a reveal that is not until a card of the card's own name.
 */
export const EFFECT_SELF_OWNER_SHUFFLES_REVEALS_UNTIL_NAMED = defineRule<Clauses>({
  id: 'effect.self-owner-shuffles-reveals-until-named',
  family: 'effect',
  leading: ["~'s", '~’s'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 701.20 (Reveal)',
    'CR 400.7 (General)',
    'CR 108.3 (Owner and Controller)',
    'CR 110.2a (Permanents)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard",
    '~’s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
  ],
  rejects: [
    "~'s owner shuffles it into their library",
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed",
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their hand",
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a creature card is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard",
    "~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named Other is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard",
    "~'s owner shuffles it into their library. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard",
    "~'s controller shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard",
  ],
  parse: single(
    'effect.self-owner-shuffles-reveals-until-named',
    sequence(
      family<IrNoun>('noun', { only: ['noun.self-owner'] }),
      literal(
        ' shuffles it into their library. if that player does, they reveal cards from the top of that library until a card named ~ is revealed. the player puts that card onto the battlefield and all other cards revealed this way into their graveyard',
      ),
    ),
    ([player]) => ({ verb: 'shuffleSelfRevealUntilNamed', args: { player } }),
  ),
});

/**
 * `effect.target-opponent-reveals-until-becomes-copy`: "target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of
 * turn. Then that player puts all cards revealed this way on the bottom of their library in a random order" (Nascent Metamorph, CR 701.20, 707.2, 613.1a, 611.2a, 401.4, 401.5): three sentences
 * that `splitSentences` keeps together (`segment-reveal-until.ts`). The engine's `revealUntil` of the library of that player (`from`) that moves nothing, the `becomeCopy` of the permanent with the
 * ability of the card found while it is still in the library, until end of turn, then `bottomRevealed`: every card revealed, the card found too. Not read: another player, another
 * permanent than the one with the ability, another duration, another place or order for the cards.
 */
export const EFFECT_TARGET_OPPONENT_REVEALS_UNTIL_BECOMES_COPY = defineRule<Clauses>({
  id: 'effect.target-opponent-reveals-until-becomes-copy',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 707.2 (Copying Objects)',
    'CR 613.1a (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 401.4 (Library)',
    'CR 401.5 (Library)',
  ],
  examples: [
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn. Then that player puts all cards revealed this way on the bottom of their library in a random order',
    'target opponent reveals cards from the top of their library until they reveal a land card. ~ becomes a copy of that card until end of turn. Then that player puts all cards revealed this way on the bottom of their library in a random order',
  ],
  rejects: [
    'target opponent reveals cards from the top of their library until they reveal a creature card',
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn',
    'target player reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn. Then that player puts all cards revealed this way on the bottom of their library in a random order',
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card. Then that player puts all cards revealed this way on the bottom of their library in a random order',
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until your next turn. Then that player puts all cards revealed this way on the bottom of their library in a random order',
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn. Then that player puts all cards revealed this way into their graveyard',
    'target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn. Then that player puts all cards revealed this way on the bottom of their library in any order',
  ],
  parse: single(
    'effect.target-opponent-reveals-until-becomes-copy',
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && noun.filter.player === 'opponent',
      ),
      literal(' reveals cards from the top of their library until they reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal(
        '. ~ becomes a copy of that card until end of turn. then that player puts all cards revealed this way on the bottom of their library in a random order',
      ),
    ),
    ([player, , card]) => ({
      verb: 'revealUntilBecomeCopy',
      args: { player, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

/**
 * `effect.reveal-hand-or-top-put-creature` (Eladamri, Korvecdal; CR 701.20a, 608.2c, 608.2d): "reveal a card from your hand or the top card of your library. If you reveal a creature card
 * this way, put it onto the battlefield." The controller chooses the source as the ability resolves. Revealing a card of the hand that is no creature card does nothing, so the hand
 * is offered as the choice of one of its creature cards. Not read: another card kind, another destination.
 */
export const EFFECT_REVEAL_HAND_OR_TOP_PUT_CREATURE = defineRule<Clauses>({
  id: 'effect.reveal-hand-or-top-put-creature',
  family: 'effect',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'reveal a card from your hand or the top card of your library. If you reveal a creature card this way, put it onto the battlefield',
  ],
  rejects: [
    'reveal a card from your hand. If you reveal a creature card this way, put it onto the battlefield',
    'reveal a card from your hand or the top card of your library. If you reveal a land card this way, put it onto the battlefield',
    'reveal a card from your hand or the top card of your library. If you reveal a creature card this way, put it into your hand',
  ],
  parse: single(
    'effect.reveal-hand-or-top-put-creature',
    literal(
      'reveal a card from your hand or the top card of your library. if you reveal a creature card this way, put it onto the battlefield',
    ),
    () => ({ verb: 'revealHandOrTopPutCreature', args: {} }),
  ),
});

export const REVEAL_UNTIL_OTHER_EFFECT_RULES = [
  EFFECT_PLAYER_REVEALS_UNTIL_YOU_PUT,
  EFFECT_REVEAL_HAND_OR_TOP_PUT_CREATURE,
  EFFECT_CONTROLLER_REVEALS_UNTIL_PUTS,
  EFFECT_THAT_PLAYER_REVEALS_UNTIL_YOU_PUT_REST_GRAVEYARD,
  EFFECT_SELF_OWNER_SHUFFLES_REVEALS_UNTIL_NAMED,
  EFFECT_TARGET_OPPONENT_REVEALS_UNTIL_BECOMES_COPY,
];
