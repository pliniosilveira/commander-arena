/**
 * Effect rules of the Mind Seize deck, group B (issue 239): "each player chooses a permanent and puts a counter on it" (Eye of Doom) and casting an instant or sorcery card among the
 * cards a permanent exiled (Jeleva, Nephalia's Scourge).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { COUNTER_NAME } from './counters';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const CHOOSE_ID = 'effect.each-player-chooses-and-counters';

/**
 * `effect.each-player-chooses-and-counters`: "each player chooses a nonland permanent and puts a doom counter on it" (CR 101.4, 608.2d, 122.1): each player, in turn order from the
 * active player, chooses one permanent, and each then puts a counter on their choice. The engine's `eachPlayerChoosesCounter`. Not read: "each opponent", "you", a choice of several,
 * a number of counters other than one, "target", "they control", "on each".
 */
export const EFFECT_EACH_PLAYER_CHOOSES_AND_COUNTERS = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (Handling Simultaneous Actions)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'each player chooses a nonland permanent and puts a doom counter on it',
    'each player chooses a creature and puts a -1/-1 counter on it',
  ],
  rejects: [
    'each opponent chooses a nonland permanent and puts a doom counter on it',
    'each player chooses a nonland permanent',
    'each player chooses two creatures and puts a doom counter on each of them',
    'each player chooses a nonland permanent and puts two doom counters on it',
    'each player chooses a nonland permanent and destroys it',
    'each player chooses a nonland permanent and puts a doom counter on it and draws a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each player chooses '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
        (noun) => noun.det === 'a' && !noun.plural && !noun.upTo,
      ),
      pattern(/ and puts an? /iu),
      spanned(pattern(COUNTER_NAME)),
      pattern(new RegExp(` counter on it${BOUNDARY}(?!\\s+(?:and|then)(?![\\p{L}\\p{N}]))`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what, , name] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          CHOOSE_ID,
          'eachPlayerChoosesCounter',
          {
            what,
            counter: {
              kind: 'counterSpec',
              name: name.value[0].toLowerCase(),
              span: name.span,
              rule: CHOOSE_ID,
            },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const CAST_ID = 'effect.cast-instant-or-sorcery-from-linked';

/**
 * `effect.cast-instant-or-sorcery-from-linked`: "you may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost" (CR 608.2g, 118.9, 607.2a): the
 * engine's `castFree` of the `linkedExile` cards of the permanent, of which only an instant or a sorcery is offered. Not read: another kind of card, "any number of", "this turn",
 * "it", a trailing instruction.
 */
export const EFFECT_CAST_INSTANT_OR_SORCERY_FROM_LINKED = defineRule<Clauses>({
  id: CAST_ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    'you may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost',
    'cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost',
  ],
  rejects: [
    'you may cast an instant spell from among cards exiled with ~ without paying its mana cost',
    'you may cast an instant or sorcery spell from among cards exiled with it without paying its mana cost',
    'you may cast an instant or sorcery spell from among them without paying its mana cost',
    'you may cast an instant or sorcery spell from among cards exiled with ~',
    'you may cast any number of instant or sorcery spells from among cards exiled with ~ without paying their mana costs',
    'you may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /(you may )?cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    return {
      ok: true,
      value: [
        makeClause(
          CAST_ID,
          'castLinkedInstantOrSorcery',
          { may: flag(CAST_ID, head.value[0] !== undefined && head.value[0] !== '', span) },
          span,
        ),
      ],
      pos: head.pos,
    };
  },
});

export const MIND_SEIZE_B_EFFECT_RULES = [
  EFFECT_EACH_PLAYER_CHOOSES_AND_COUNTERS,
  EFFECT_CAST_INSTANT_OR_SORCERY_FROM_LINKED,
];
