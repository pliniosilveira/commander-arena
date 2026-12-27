/**
 * Effect rules for casting the card an earlier sentence chose from your graveyard (Conduit of Worlds): "Choose target nonland permanent card in your graveyard. If you haven't
 * cast a spell this turn, you may cast that card. If you do, you can't cast additional spells this turn." The first sentence is `effect.choose-graveyard-cards`, the conditions
 * are `condition.no-spell-cast-this-turn` and `condition.if-you-do`; the lowerings are in `lower/graveyard-cast.ts` and `lower/sentences.ts`.
 */
import { choice, fail, literal, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrTypeList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause, operands, single } from './operands';

const CAST_THAT_CARD = 'effect.may-cast-that-card';

/**
 * `effect.may-cast-that-card`: "you may cast that card" (CR 608.2g: a spell cast as an effect resolves, with no timing restriction, paying its mana cost; CR 608.2c: "that
 * card" is the card an earlier instruction of the text chose; CR 601.2: the steps of casting). The engine's `castCard` on the target card of your graveyard that the binding pass
 * names, which asks the controller itself, so "you may" is that question. Not read: "that card" with more words ("from your graveyard", "this turn", "without paying its mana
 * cost"), "it", several cards, a cast that is not an offer, a second instruction joined to it.
 */
export const EFFECT_MAY_CAST_THAT_CARD = defineRule<Clauses>({
  id: CAST_THAT_CARD,
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: ['you may cast that card', 'you may cast that nonland permanent card'],
  rejects: [
    'cast that card',
    'you may cast it',
    'you may cast those cards',
    'you may cast that card this turn',
    'you may cast that card from your graveyard',
    'you may cast that card without paying its mana cost',
    'you may cast that card and draw a card',
    'you may cast that card, then draw a card',
    'you may cast target card',
    'you may cast that creature',
  ],
  parse: single(
    CAST_THAT_CARD,
    sequence(
      literal('you may cast '),
      // "that card", "that nonland permanent card": the words between "that" and "card" name the card, never a second instruction ("that card and draw a card").
      satisfy(
        family<IrNoun>('noun', { only: ['noun.that-card'] }),
        (noun) =>
          !/\b(?:and|or|then|that|you|put|from|with|card)\b/iu.test(
            (noun.filter.raw ?? '').slice(5, -4),
          ),
      ),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      pattern(/(?=\.|$)/u),
    ),
    ([, objects]) => ({
      verb: 'castThatCard',
      args: { objects, may: flag(CAST_THAT_CARD, true, objects.span) },
    }),
  ),
});

const CAST_DISCARDED = 'effect.may-cast-discarded-card-from-graveyard';

/**
 * `effect.may-cast-discarded-card-from-graveyard`: "you may cast it from your graveyard", "you may cast that card from your graveyard" (Oskar, Rubbish Reclaimer; CR 701.9a, 608.2g, 601.2:
 * the card a player discarded is in the graveyard, and an ability the discard triggered may let it be cast from there as it resolves, with no timing restriction, paying its mana cost).
 * "It" is the card the trigger is about, which the lowering checks (a trigger about one discarded card). The engine's `castCard` of that card, which asks the controller itself, so "you may"
 * is that question. Not read: no "you may", another zone or owner, "this turn", "without paying its mana cost", another card, a second instruction joined to it.
 */
export const EFFECT_MAY_CAST_DISCARDED_CARD_FROM_GRAVEYARD = defineRule<Clauses>({
  id: CAST_DISCARDED,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 701.9a (Discard)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    'you may cast it from your graveyard',
    'you may cast that card from your graveyard',
    // The sentence parser takes "you may" as the clause's optional mark when it can.
    'cast it from your graveyard',
  ],
  rejects: [
    'you may cast it',
    'you may cast it from a graveyard',
    'you may cast it from your hand',
    'you may cast it from an opponent’s graveyard',
    'you may cast it from your graveyard this turn',
    'you may cast it from your graveyard without paying its mana cost',
    'you may cast it from your graveyard and draw a card',
    'you may cast those cards from your graveyard',
    'you may cast another card from your graveyard',
    'you may cast ~ from your graveyard',
  ],
  parse: single(
    CAST_DISCARDED,
    sequence(
      optional(literal('you may '), null),
      literal('cast '),
      operands(['noun.it', 'noun.that-card'], CAST_DISCARDED),
      literal(' from your graveyard'),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      pattern(/(?=\.|$)/u),
    ),
    ([may, , objects]) => ({
      verb: 'castDiscardedFromGraveyard',
      args: { objects, may: flag(CAST_DISCARDED, may !== null, objects.span) },
    }),
  ),
});

const CAST_THIS_FROM_GRAVEYARD = 'effect.may-cast-this-from-graveyard';

/**
 * `effect.may-cast-this-from-graveyard`: "you may cast ~ from your graveyard" (CR 113.6b: an ability that works from the graveyard; CR 608.2g: a spell cast as an effect resolves,
 * with no timing restriction, paying its mana cost; CR 601.2: the steps of casting). The engine's `castCard` on the card with the ability, which asks the controller itself, so "you may"
 * is that question. Not read: no "you may", another zone or owner, "this turn", "without paying its mana cost", another card, a second instruction joined to it.
 */
export const EFFECT_MAY_CAST_THIS_FROM_GRAVEYARD = defineRule<Clauses>({
  id: CAST_THIS_FROM_GRAVEYARD,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 113.6b (Abilities)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    'you may cast ~ from your graveyard',
    'cast ~ from your graveyard',
    // Syrix, Carrier of the Flame: the card says "this card".
    'you may cast this card from your graveyard',
  ],
  rejects: [
    'cast ~',
    'you may cast ~',
    'you may cast ~ from a graveyard',
    'you may cast ~ from your hand',
    'you may cast ~ from an opponent’s graveyard',
    'you may cast ~ from your graveyard this turn',
    'you may cast ~ from your graveyard without paying its mana cost',
    'you may cast ~ from your graveyard and draw a card',
    'you may cast that card from your graveyard',
    'you may cast another card from your graveyard',
  ],
  parse: single(
    CAST_THIS_FROM_GRAVEYARD,
    sequence(
      optional(spanned(literal('you may ')), null),
      choice(literal('cast ~ from your graveyard'), literal('cast this card from your graveyard')),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      pattern(/(?=\.|$)/u),
    ),
    ([may]) => ({
      verb: 'castThisFromGraveyard',
      args: {
        may: flag(CAST_THIS_FROM_GRAVEYARD, may !== null, may?.span ?? { start: 0, end: 0 }),
      },
    }),
  ),
});

const CAST_AS_ADVENTURE = 'effect.may-cast-it-as-adventure';

/**
 * `effect.may-cast-it-as-adventure`: "you may cast it from your graveyard as an Adventure until the end of your next turn" (Hildibrand Manderville, issue 98; CR 601.2: casting from
 * a graveyard when an effect permits it; CR 715.3: casting an adventurer card as an Adventure; CR 611.2a, 500.1: the permission lasts to the end of the controller's next turn).
 * "It" is the card a permanent that died became; the engine's `mayCast` with `adventure`, which is the permission, so "you may" is no question of its own. Not read: another zone or owner, another duration ("this turn"), no "as an Adventure", another card, a second instruction joined to it.
 */
export const EFFECT_MAY_CAST_IT_AS_ADVENTURE = defineRule<Clauses>({
  id: CAST_AS_ADVENTURE,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 715.3 (Adventurer Cards)',
    'CR 611.2a (Continuous Effects)',
    'CR 500.1 (Beginning of Turn)',
  ],
  examples: [
    'you may cast it from your graveyard as an adventure until the end of your next turn',
    'cast it from your graveyard as an adventure until the end of your next turn',
  ],
  rejects: [
    'you may cast it from your graveyard as an adventure',
    'you may cast it from your graveyard as an adventure this turn',
    'you may cast it from your graveyard until the end of your next turn',
    'you may cast it from a graveyard as an adventure until the end of your next turn',
    'you may cast it from exile as an adventure until the end of your next turn',
    'you may cast that card from your graveyard as an adventure until the end of your next turn',
    'you may cast it from your graveyard as an adventure until the end of your next turn and draw a card',
    'you may cast it from your graveyard as an adventure until your next turn',
  ],
  parse: single(
    CAST_AS_ADVENTURE,
    sequence(
      // The sentence parser takes "you may" as the clause's optional mark when it can, and leaves it in the words otherwise.
      optional(literal('you may '), null),
      literal('cast '),
      operands(['noun.it'], CAST_AS_ADVENTURE),
      literal(' from your graveyard as an adventure until the end of your next turn'),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      pattern(/(?=\.|$)/u),
    ),
    ([, , objects]) => ({ verb: 'mayCastAdventure', args: { objects } }),
  ),
});

const CAST_IT_THIS_TURN = 'effect.may-cast-it-from-graveyard-this-turn';

/**
 * `effect.may-cast-it-from-graveyard-this-turn`: "you may cast it from your graveyard this turn" (Skyclave Shade; CR 113.6b, 601.2, 611.2a: an ability that works from the graveyard gives
 * its card the permission to be cast from there for the rest of the turn, at the timing of its type and for its ordinary cost). "It" is the card with the ability, which the lowering
 * checks (the ability's own intervening "if this card is in your graveyard"); the engine's `mayCast` of that card, which is the permission, so "you may" is no question of its own. Not
 * read: another zone or owner, another duration, another card, a second instruction joined to it.
 */
export const EFFECT_MAY_CAST_IT_FROM_GRAVEYARD_THIS_TURN = defineRule<Clauses>({
  id: CAST_IT_THIS_TURN,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: ['CR 113.6b (Abilities)', 'CR 601.2 (Casting Spells)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'you may cast it from your graveyard this turn',
    'cast it from your graveyard this turn',
  ],
  rejects: [
    'you may cast it from your graveyard',
    'you may cast it from a graveyard this turn',
    'you may cast it from exile this turn',
    'you may cast it from your graveyard until end of turn',
    'you may cast it from your graveyard until the end of your next turn',
    'you may cast that card from your graveyard this turn',
    'you may cast it from your graveyard this turn and draw a card',
    'you may cast it from your graveyard this turn without paying its mana cost',
  ],
  parse: single(
    CAST_IT_THIS_TURN,
    sequence(
      optional(literal('you may '), null),
      literal('cast '),
      operands(['noun.it'], CAST_IT_THIS_TURN),
      literal(' from your graveyard this turn'),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      pattern(/(?=\.|$)/u),
    ),
    ([, , objects]) => ({ verb: 'mayCastItThisTurn', args: { objects } }),
  ),
});

const CANT_CAST_MORE = 'effect.cant-cast-additional-spells';

/**
 * `effect.cant-cast-additional-spells`: "you can't cast additional spells this turn" (CR 101.2: "can't" beats "can"; CR 611.2a: an effect of a resolving ability lasts for the
 * time it says; CR 601.2: a spell cast earlier is unaffected). The engine's `playerCantCastSpells` for the controller until end of turn. Not read: "you can't cast spells this turn"
 * (no spell is "additional"), "target player", "each opponent", another duration, a count, a second instruction joined to it.
 */
export const EFFECT_CANT_CAST_ADDITIONAL_SPELLS = defineRule<Clauses>({
  id: CANT_CAST_MORE,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 101.2 (Golden Rules)', 'CR 611.2a (Continuous Effects)', 'CR 601.2 (Casting Spells)'],
  examples: [
    "you can't cast additional spells this turn",
    'you can’t cast additional spells this turn',
  ],
  rejects: [
    "you can't cast additional spells",
    "you can't cast spells this turn",
    "you can't cast additional spells this game",
    "you can't cast additional spells until end of turn",
    "you can't cast additional spells this turn and draw a card",
    "target player can't cast additional spells this turn",
    "you can't cast an additional spell this turn",
    'you can cast additional spells this turn',
  ],
  parse: single(
    CANT_CAST_MORE,
    pattern(new RegExp(`you can['’]t cast additional spells this turn${BOUNDARY}`, 'iu')),
    () => ({ verb: 'cantCastAdditionalSpells', args: {} }),
  ),
});

const CANT_CAST_UNTIL_NEXT_TURN = 'effect.cant-cast-until-your-next-turn';

/**
 * `effect.cant-cast-until-your-next-turn`: "you can't cast spells until your next turn" (issue 128, Innocuous Researcher; CR 101.2: "can't" beats "can"; CR 611.2a, 500.1: the effect of a
 * resolving ability lasts until the controller's next turn begins; CR 601.2: a spell cast earlier is unaffected). The engine's `playerCantCastSpells` for the controller until their next
 * turn. Not read: "target player", "each opponent", "additional spells", another duration, a second instruction joined to it.
 */
export const EFFECT_CANT_CAST_UNTIL_YOUR_NEXT_TURN = defineRule<Clauses>({
  id: CANT_CAST_UNTIL_NEXT_TURN,
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 611.2a (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "you can't cast spells until your next turn",
    'you can’t cast spells until your next turn',
  ],
  rejects: [
    "you can't cast spells",
    "you can't cast spells this turn",
    "you can't cast spells until end of turn",
    "you can't cast additional spells until your next turn",
    "target player can't cast spells until your next turn",
    "you can't cast spells until your next turn and draw a card",
    "you can't cast a spell until your next turn",
  ],
  parse: single(
    CANT_CAST_UNTIL_NEXT_TURN,
    pattern(new RegExp(`you can['’]t cast spells until your next turn${BOUNDARY}`, 'iu')),
    () => ({ verb: 'cantCastUntilYourNextTurn', args: {} }),
  ),
});

const PLAYERS_CANT_CAST_TYPES = 'effect.players-cant-cast-types-until-end-of-your-next-turn';
const CAST_TYPE = '(creature|planeswalker|artifact|enchantment|instant|sorcery)';

/**
 * `effect.players-cant-cast-types-until-end-of-your-next-turn`: "players can't cast creature or planeswalker spells until the end of your next turn" (Single Combat; CR 101.2: "can't"
 * beats "can"; CR 611.2a, 500.1: the effect of a resolving spell lasts until the cleanup step of the controller's next turn, the one that comes after this moment; CR 601.2: a spell cast
 * earlier is unaffected). The engine's `playerCantCastSpells` for each player, with the card types of the spells it stops. Not read: another subject ("your opponents", "you", "target
 * player"), spells with no type, more than two types, another duration, a second instruction joined to it.
 */
export const EFFECT_PLAYERS_CANT_CAST_TYPES_UNTIL_END_OF_YOUR_NEXT_TURN = defineRule<Clauses>({
  id: PLAYERS_CANT_CAST_TYPES,
  family: 'effect',
  leading: ['players'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 611.2a (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    "players can't cast creature or planeswalker spells until the end of your next turn",
    'players can’t cast creature or planeswalker spells until the end of your next turn',
    "players can't cast creature spells until the end of your next turn",
  ],
  rejects: [
    "players can't cast creature or planeswalker spells",
    "players can't cast creature or planeswalker spells this turn",
    "players can't cast creature or planeswalker spells until your next turn",
    "players can't cast creature or planeswalker spells until the end of turn",
    "players can't cast spells until the end of your next turn",
    "players can't cast creature or creature spells until the end of your next turn",
    "players can't cast creature, artifact or planeswalker spells until the end of your next turn",
    "your opponents can't cast creature spells until the end of your next turn",
    "players can't cast creature or planeswalker spells until the end of your next turn and draw a card",
    "players can't cast a creature spell until the end of your next turn",
    'players can cast creature spells until the end of your next turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `players can['’]t cast ${CAST_TYPE}(?: or ${CAST_TYPE})? spells until the end of your next turn${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, first, second] = r.value.value;
    if (first === undefined) return fail(ctx, pos);
    const cardTypes = [first, ...(second === undefined ? [] : [second])].map((t) =>
      t.toLowerCase(),
    );
    if (new Set(cardTypes).size !== cardTypes.length) return fail(ctx, pos);
    const span = r.value.span;
    const what: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes,
      span,
      rule: PLAYERS_CANT_CAST_TYPES,
    };
    return {
      ok: true,
      value: [
        makeClause(
          PLAYERS_CANT_CAST_TYPES,
          'playersCantCastTypesUntilEndOfYourNextTurn',
          { what },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const OPPONENTS_CANT_CAST = 'effect.opponents-cant-cast-spells-this-turn';

/**
 * `effect.opponents-cant-cast-spells-this-turn`: "your opponents can't cast spells this turn" (Silence; CR 101.2: "can't" beats "can"; CR 611.2a: the effect of a resolving spell
 * lasts for the time it says and applies to the opponents the controller has as it resolves; CR 601.2: a spell cast earlier is unaffected). The engine's `playerCantCastSpells` for
 * each opponent until end of turn. "Noncreature spells" (Ranger-Captain of Eos, CR 205.2a) spares a spell that is a creature, whatever else it is. Not read: "target opponent",
 * "each opponent", "players" and "you" (other groups), another duration, another kind of spell, "additional", a second instruction joined to it.
 */
export const EFFECT_OPPONENTS_CANT_CAST_SPELLS_THIS_TURN = defineRule<Clauses>({
  id: OPPONENTS_CANT_CAST,
  family: 'effect',
  leading: ['your'],
  cites: ['CR 101.2 (Golden Rules)', 'CR 611.2a (Continuous Effects)', 'CR 601.2 (Casting Spells)'],
  examples: [
    "your opponents can't cast spells this turn",
    'your opponents can’t cast spells this turn',
    "Your opponents can't cast spells this turn",
    // Ranger-Captain of Eos.
    "Your opponents can't cast noncreature spells this turn",
  ],
  rejects: [
    "your opponents can't cast noncreature spells",
    "your opponents can't cast nonartifact spells this turn",
    "target opponent can't cast noncreature spells this turn",
    "your opponents can't cast spells",
    "your opponents can't cast spells this game",
    "your opponents can't cast spells until end of turn",
    "your opponents can't cast spells until your next turn",
    "your opponents can't cast additional spells this turn",
    "your opponents can't cast creature spells this turn",
    "your opponents can't cast spells this turn and you draw a card",
    "target opponent can't cast spells this turn",
    "each opponent can't cast spells this turn",
    "you can't cast spells this turn",
    'your opponents can cast spells this turn',
  ],
  parse: single(
    OPPONENTS_CANT_CAST,
    spanned(
      pattern(
        new RegExp(`your opponents can['’]t cast (noncreature )?spells this turn${BOUNDARY}`, 'iu'),
      ),
    ),
    ({ value, span }) => ({
      verb: 'opponentsCantCastSpellsThisTurn',
      args:
        value[1] === undefined
          ? {}
          : { noncreature: { kind: 'flag', value: true, span, rule: OPPONENTS_CANT_CAST } },
    }),
  ),
});

const TARGET_CANT_CAST = 'effect.target-player-cant-cast-spells-this-turn';

/**
 * `effect.target-player-cant-cast-spells-this-turn`: "target player can't cast spells this turn" (Orim's Chant; CR 101.2, 115.1, 611.2a): the engine's `playerCantCastSpells` of the
 * target until end of turn. A spell already on the stack is not affected (CR 601.2). Not read: "target opponent", "each player", "you", a kind of spell, another duration.
 */
export const EFFECT_TARGET_PLAYER_CANT_CAST_SPELLS_THIS_TURN = defineRule<Clauses>({
  id: TARGET_CANT_CAST,
  family: 'effect',
  leading: ['target'],
  cites: ['CR 101.2 (Golden Rules)', 'CR 115.1 (Targets)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "target player can't cast spells this turn",
    'Target player can’t cast spells this turn',
  ],
  rejects: [
    "target player can't cast spells",
    "target player can't cast creature spells this turn",
    "target player can't cast spells until your next turn",
    "target opponent can't cast noncreature spells this turn",
    "each player can't cast spells this turn",
    'target player can cast spells this turn',
    "target player can't cast spells this turn and you draw a card",
  ],
  parse: single(
    TARGET_CANT_CAST,
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (n) => n.det === 'target' && n.filter.raw.toLowerCase() === 'target player',
      ),
      pattern(new RegExp(` can['’]t cast spells this turn${BOUNDARY}(?! and\\b)`, 'iu')),
    ),
    ([player]) => ({ verb: 'targetPlayerCantCastSpellsThisTurn', args: { player } }),
  ),
});

const CANT_ATTACK_ALL = 'effect.creatures-cant-attack-this-turn';

/**
 * `effect.creatures-cant-attack-this-turn`: "creatures can't attack this turn" (Orim's Chant kicked; CR 508.1a, 611.2c): every creature, those that come later in the turn too, can't be
 * declared as an attacker; one already attacking is not removed from combat. The engine's `restrictGroup`. Not read: "creatures you control ..." (another rule), a kind of creature,
 * "block", another duration.
 */
export const EFFECT_CREATURES_CANT_ATTACK_THIS_TURN = defineRule<Clauses>({
  id: CANT_ATTACK_ALL,
  family: 'effect',
  leading: ['creatures'],
  cites: ['CR 508.1a (Declare Attackers Step)', 'CR 611.2c (Continuous Effects)'],
  examples: ["creatures can't attack this turn", 'Creatures can’t attack this turn'],
  rejects: [
    "creatures can't attack",
    "creatures can't attack this combat",
    "creatures can't block this turn",
    "creatures you control can't attack this turn",
    "creatures can't attack this turn and you draw a card",
  ],
  parse: single(
    CANT_ATTACK_ALL,
    spanned(pattern(new RegExp(`creatures can['’]t attack this turn${BOUNDARY}(?! and\\b)`, 'iu'))),
    () => ({ verb: 'creaturesCantAttackThisTurn', args: {} }),
  ),
});

const CANT_LOSE_NOR_WIN = 'effect.you-cant-lose-and-opponents-cant-win-this-turn';

/**
 * `effect.you-cant-lose-and-opponents-cant-win-this-turn`: "you can't lose the game this turn and your opponents can't win the game this turn" (Angel's Grace; CR 101.2, 104.2b,
 * 104.3): the engine's `playerCantLose` of the controller and of each opponent. Not read: one half alone, another duration, "players".
 */
export const EFFECT_CANT_LOSE_AND_OPPONENTS_CANT_WIN = defineRule<Clauses>({
  id: CANT_LOSE_NOR_WIN,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 101.2 (Golden Rules)', 'CR 104.2b', 'CR 104.3', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "you can't lose the game this turn and your opponents can't win the game this turn",
    'You can’t lose the game this turn and your opponents can’t win the game this turn',
  ],
  rejects: [
    "you can't lose the game this turn",
    "you can't lose the game and your opponents can't win the game",
    "you can't lose the game this turn and your opponents can't lose the game this turn",
    "players can't lose the game this turn and your opponents can't win the game this turn",
  ],
  parse: single(
    CANT_LOSE_NOR_WIN,
    spanned(
      pattern(
        new RegExp(
          `you can['’]t lose the game this turn and your opponents can['’]t win the game this turn${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'youCantLoseOpponentsCantWin', args: {} }),
  ),
});

const DAMAGE_FLOOR = 'effect.damage-life-floor-until-end-of-turn';

/**
 * `effect.damage-life-floor-until-end-of-turn`: "until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead" (Angel's Grace; CR 614.1a,
 * 120.3a): the engine's `playerDamageLifeFloor` of the controller. Not read: another floor, another player, life lost other than to damage.
 */
export const EFFECT_DAMAGE_LIFE_FLOOR = defineRule<Clauses>({
  id: DAMAGE_FLOOR,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 120.3a (Damage)'],
  examples: [
    'until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead',
  ],
  rejects: [
    'damage that would reduce your life total to less than 1 reduces it to 1 instead',
    'until end of turn, damage that would reduce your life total to less than 2 reduces it to 2 instead',
    "until end of turn, damage that would reduce a player's life total to less than 1 reduces it to 1 instead",
    'until end of turn, damage that would reduce your life total to less than 1 is prevented instead',
  ],
  parse: single(
    DAMAGE_FLOOR,
    spanned(
      pattern(
        new RegExp(
          `until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'damageLifeFloorThisTurn', args: {} }),
  ),
});

const EXCESS_MANA = 'effect.excess-damage-add-that-much-red';

/**
 * `effect.excess-damage-add-that-much-red`: "if the creature the opponent controls is dealt excess damage this way, add that much {R}" (The Last Agni Kai; CR 120.10, 608.2c, 106.4):
 * after a fight, one {R} for each point of excess damage dealt to the creature it was against. Not read: another creature, color or amount.
 */
export const EFFECT_EXCESS_DAMAGE_ADD_RED = defineRule<Clauses>({
  id: EXCESS_MANA,
  family: 'effect',
  leading: ['if'],
  cites: ['CR 120.10 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)', 'CR 106.4 (Mana)'],
  examples: [
    'if the creature the opponent controls is dealt excess damage this way, add that much {R}',
  ],
  rejects: [
    'if the creature you control is dealt excess damage this way, add that much {R}',
    'if the creature the opponent controls is dealt damage this way, add that much {R}',
    'if the creature the opponent controls is dealt excess damage this way, add that much {G}',
    'if the creature the opponent controls is dealt excess damage this way, draw that many cards',
  ],
  parse: single(
    EXCESS_MANA,
    spanned(
      pattern(
        /if the creature the opponent controls is dealt excess damage this way, add that much \{R\}(?![\p{L}\p{N}])/iu,
      ),
    ),
    () => ({ verb: 'addRedPerExcess', args: {} }),
  ),
});

const KEEP_RED = 'effect.keep-unspent-red-mana-this-turn';

/**
 * `effect.keep-unspent-red-mana-this-turn`: "until end of turn, you don't lose unspent red mana as steps and phases end" (CR 500.5, 106.4, 611.2a): the engine's
 * `playerKeepsUnspentMana`. Not read: another color, another duration, "this mana", another player.
 */
export const EFFECT_KEEP_UNSPENT_RED_THIS_TURN = defineRule<Clauses>({
  id: KEEP_RED,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 500.5 (Turn Structure)', 'CR 106.4 (Mana)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "until end of turn, you don't lose unspent red mana as steps and phases end",
    'until end of turn, you don’t lose unspent red mana as steps and phases end',
  ],
  rejects: [
    "you don't lose unspent red mana as steps and phases end",
    "until end of turn, you don't lose unspent green mana as steps and phases end",
    "until end of turn, you don't lose this mana as steps and phases end",
    "until end of turn, players don't lose unspent red mana as steps and phases end",
  ],
  parse: single(
    KEEP_RED,
    spanned(
      pattern(
        new RegExp(
          `until end of turn, you don['’]t lose unspent red mana as steps and phases end${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'keepUnspentRed', args: {} }),
  ),
});

export const GRAVEYARD_CAST_EFFECT_RULES = [
  EFFECT_EXCESS_DAMAGE_ADD_RED,
  EFFECT_KEEP_UNSPENT_RED_THIS_TURN,
  EFFECT_CANT_LOSE_AND_OPPONENTS_CANT_WIN,
  EFFECT_DAMAGE_LIFE_FLOOR,
  EFFECT_TARGET_PLAYER_CANT_CAST_SPELLS_THIS_TURN,
  EFFECT_CREATURES_CANT_ATTACK_THIS_TURN,
  EFFECT_OPPONENTS_CANT_CAST_SPELLS_THIS_TURN,
  EFFECT_CANT_CAST_UNTIL_YOUR_NEXT_TURN,
  EFFECT_MAY_CAST_THAT_CARD,
  EFFECT_MAY_CAST_THIS_FROM_GRAVEYARD,
  EFFECT_MAY_CAST_DISCARDED_CARD_FROM_GRAVEYARD,
  EFFECT_MAY_CAST_IT_AS_ADVENTURE,
  EFFECT_MAY_CAST_IT_FROM_GRAVEYARD_THIS_TURN,
  EFFECT_CANT_CAST_ADDITIONAL_SPELLS,
  EFFECT_PLAYERS_CANT_CAST_TYPES_UNTIL_END_OF_YOUR_NEXT_TURN,
].map(quietly);
