/**
 * Static ability of the opponents skipping extra turns (Trouble in Pairs): "If an opponent would begin an extra turn, that player skips that turn instead." (CR 614.10, 500.7), the
 * engine's `opponentsSkipExtraTurns`.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.opponents-skip-extra-turns`: "If an opponent would begin an extra turn, that player skips that turn instead." (CR 614.10: an effect that makes a player skip a turn is a
 * replacement effect, and a turn that has begun can no longer be skipped; CR 500.7: an extra turn is a turn an effect added; CR 604.1: a static ability of the permanent, lost with its
 * abilities). The subject is the controller of the permanent, whose opponents skip. Not read: another player ("you", "a player", "each opponent"), a regular turn ("a turn", "their next
 * turn"), "skips an extra turn" with no "instead", a duration or a condition, and more words after it.
 */
export const STATIC_OPPONENTS_SKIP_EXTRA_TURNS = defineRule<IrStatic>({
  id: 'static.opponents-skip-extra-turns',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 614.10 (Replacement Effects)',
    'CR 500.7 (General)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['If an opponent would begin an extra turn, that player skips that turn instead.'],
  rejects: [
    'If an opponent would begin an extra turn, that player skips that turn instead',
    'If you would begin an extra turn, you skip that turn instead.',
    'If an opponent would begin a turn, that player skips that turn instead.',
    'If an opponent would begin an extra turn, that player skips that turn.',
    'If an opponent would begin an extra turn, that player skips that turn instead until end of turn.',
    'If an opponent would begin an extra turn, that player skips that turn instead and you draw a card.',
    'If an opponents would begin an extra turn, that player skips that turn instead.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if an opponent would begin an extra turn, that player skips that turn instead\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.opponents-skip-extra-turns',
        subjectNoun('you', 'you', { start: pos, end: r.pos }, 'static.opponents-skip-extra-turns'),
        [{ kind: 'opponentsSkipExtraTurns' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.players-skip-extra-turns`: "If a player would begin an extra turn, that player skips that turn instead." (Gerrard's Hourglass Pendant; CR 614.10, 500.7, 604.1): as
 * `static.opponents-skip-extra-turns`, for every player, the controller of the permanent included. Not read: "you", "an opponent", a regular turn, no "instead", a duration or a
 * condition, and more words after it.
 */
export const STATIC_PLAYERS_SKIP_EXTRA_TURNS = defineRule<IrStatic>({
  id: 'static.players-skip-extra-turns',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 614.10 (Replacement Effects)',
    'CR 500.7 (General)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['If a player would begin an extra turn, that player skips that turn instead.'],
  rejects: [
    'If a player would begin an extra turn, that player skips that turn instead',
    'If an opponent would begin an extra turn, that player skips that turn instead.',
    'If you would begin an extra turn, you skip that turn instead.',
    'If a player would begin a turn, that player skips that turn instead.',
    'If a player would begin an extra turn, that player skips that turn.',
    'If a player would begin an extra turn, that player skips that turn instead until end of turn.',
    'If a player would begin an extra turn, that player skips that turn instead and you draw a card.',
    'If players would begin an extra turn, that player skips that turn instead.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if a player would begin an extra turn, that player skips that turn instead\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.players-skip-extra-turns',
        subjectNoun('you', 'you', { start: pos, end: r.pos }, 'static.players-skip-extra-turns'),
        [{ kind: 'playersSkipExtraTurns' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const SKIP_EXTRA_TURNS_STATIC_RULES = [
  STATIC_OPPONENTS_SKIP_EXTRA_TURNS,
  STATIC_PLAYERS_SKIP_EXTRA_TURNS,
].map(quietly);
