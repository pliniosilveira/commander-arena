/**
 * `condition.defending-player-controls`: "defending player controls an artifact", "defending player controls an untapped land", "defending player controls three or more artifacts"
 * (Bouncing Beebles, Scrapdiver Serpent, Bubbling Beebles, Neurok Spy, Hazy Homunculus; CR 508.5, 509.1b, 611.3a), the "as long as" of a static ability of an attacker. The engine's
 * `defendingPlayerControlsAtLeast`, read as the blockers are declared. Not read: a basic land type ("controls a Swamp" is landwalk), a controller of its own ("an artifact you control"),
 * another player ("that player", "an opponent", "the defending player"), "no", "fewer", "more ... than you", "at least as many".
 */
import { choice, literal, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition, IrFilter } from '../../ir/types';
import { quantity } from '../amount/index';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';

const COUNT: Parser<number> = satisfy(quantity, (n) => n >= 1);
const ID = 'condition.defending-player-controls';

const kind = (plural: boolean): Parser<IrFilter> =>
  satisfy(
    map(permanentPhrase(plural, 'notBasicLand'), withoutZone),
    (filter) => filter.controller === undefined,
  );

export const CONDITION_DEFENDING_PLAYER_CONTROLS = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['defending'],
  cites: [
    'CR 508.5 (Declare Attackers Step)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 611.3a (Continuous Effects from Static Abilities)',
  ],
  examples: [
    'defending player controls an artifact',
    'defending player controls an enchantment',
    'defending player controls an untapped land',
    'defending player controls three or more artifacts',
  ],
  rejects: [
    'defending player controls an artifact.',
    'defending player controls a Swamp',
    'defending player controls an artifact you control',
    'defending player controls an artifact or an enchantment',
    'defending player controls no artifacts',
    'defending player controls more artifacts than you',
    'defending player controls at least as many artifacts as you',
    'defending player controls two artifacts',
    'defending player controls',
    'the defending player controls an artifact',
    'that player controls an artifact',
    'an opponent controls an artifact',
    'you control an artifact',
  ],
  parse: (ctx, pos) => {
    const one = sequence(pattern(/an? /i), kind(false));
    const many = sequence(spanned(COUNT), literal(' or more '), kind(true));
    const r = sequence(
      literal('defending player controls '),
      choice(
        map(one, ([, filter]) => ({ count: 1, filter })),
        map(many, ([count, , filter]) => ({ count: count.value, filter })),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { count, filter } = r.value[1];
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'defendingPlayerControlsAtLeast',
          of: {
            kind: 'noun',
            det: 'each',
            filter,
            upTo: false,
            plural: true,
            other: false,
            span,
            rule: ID,
          },
          count,
        },
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const DEFENDING_PLAYER_CONTROLS_CONDITION_RULES = [CONDITION_DEFENDING_PLAYER_CONTROLS].map(
  quietly,
);
