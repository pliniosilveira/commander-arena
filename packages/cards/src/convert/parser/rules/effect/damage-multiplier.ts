/**
 * Effect rule of the Sac It All deck (Isengard Unleashed): "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple
 * that damage instead." (CR 614.1a, 614.5, 120.3, 611.2a). The engine's `multiplyDamageThisTurn`.
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.damage-multiplier-this-turn';

const WORDS: Readonly<Record<string, number>> = { double: 2, triple: 3 };

const BODY =
  /if a source you control would deal damage( this turn)? to an opponent or a permanent an opponent controls( this turn)?, it deals (double|triple) that damage instead(?![\p{L}\p{N}])/iu;
const END = /^(?:\.|$)/u;

/**
 * `effect.damage-multiplier-this-turn`: "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead"
 * (CR 614.1a: "instead" makes it a replacement effect; CR 120.3: the same source deals the damage; CR 611.2a: for the turn; CR 102.2: "an opponent" is any opponent). "This turn" stands
 * after "damage" or at the end of the recipients, once. Not read: a source of a color or type, another player's source, other recipients, only combat or noncombat damage, another
 * length ("this combat", "until your next turn"), another factor ("quadruple", "twice that much", "that much plus"), more words in the sentence.
 */
export const EFFECT_DAMAGE_MULTIPLIER_THIS_TURN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.5 (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 611.2a (Continuous Effects)',
    'CR 102.2 (Players)',
  ],
  examples: [
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls this turn, it deals triple that damage instead',
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals double that damage instead',
  ],
  rejects: [
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals triple that damage instead',
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls this turn, it deals triple that damage instead',
    'If a source would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead',
    'If a red source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead',
    'If a source you control would deal damage this turn to an opponent, it deals triple that damage instead',
    'If a source you control would deal damage this turn to a creature an opponent controls, it deals triple that damage instead',
    'If a source you control would deal combat damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead',
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals quadruple that damage instead',
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead and you draw a card',
    'If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead',
  ],
  parse: (ctx, pos) => {
    const read = pattern(BODY)(ctx, pos);
    if (!read.ok) return read;
    const [, before, after, word] = read.value;
    // "This turn" exactly once: the effect has a length (CR 611.2a) and a second one is no length of this effect.
    const factor = WORDS[(word ?? '').toLowerCase()];
    if ((before === undefined) === (after === undefined) || factor === undefined) {
      return fail(ctx, pos);
    }
    if (!END.test(ctx.text.slice(read.pos))) return fail(ctx, pos);
    const span = { start: pos, end: read.pos };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'multiplyDamageThisTurn',
          { multiplier: { kind: 'number', value: factor, span } },
          span,
        ),
      ],
      pos: read.pos,
    };
  },
});

const TO_PLAYER_ID = 'effect.damage-multiplier-to-player';

/**
 * `effect.damage-multiplier-to-player`: "until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead"
 * (Lightning, Army of One; CR 614.1a, 120.3, 611.2a): any source, the player of the trigger and their permanents, until the controller's next turn. Not read: another player, source,
 * length or factor, only combat damage, more words in the sentence.
 */
export const EFFECT_DAMAGE_MULTIPLIER_TO_PLAYER = defineRule<Clauses>({
  id: TO_PLAYER_ID,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 120.3 (Damage)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'Until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead',
  ],
  rejects: [
    'Until end of turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead',
    'Until your next turn, if a source you control would deal damage to that player or a permanent that player controls, it deals double that damage instead',
    'Until your next turn, if a source would deal damage to that player, it deals double that damage instead',
    'Until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals triple that damage instead',
  ],
  parse: (ctx, pos) => {
    const read = pattern(
      /until your next turn, if a source would deal damage to that player or a permanent that player controls, it deals double that damage instead(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!read.ok) return read;
    if (!END.test(ctx.text.slice(read.pos))) return fail(ctx, pos);
    const span = { start: pos, end: read.pos };
    return {
      ok: true,
      value: [makeClause(TO_PLAYER_ID, 'multiplyDamageToPlayer', {}, span)],
      pos: read.pos,
    };
  },
});

export const DAMAGE_MULTIPLIER_EFFECT_RULES = [
  EFFECT_DAMAGE_MULTIPLIER_THIS_TURN,
  EFFECT_DAMAGE_MULTIPLIER_TO_PLAYER,
].map(quietly);
