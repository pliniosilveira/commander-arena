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

/**
 * `static.skip-your-draw-step`: "Skip your draw step." (Wild Wasteland; CR 614.10: an effect that makes a player skip a step is a replacement effect, and a step that has begun can no
 * longer be skipped; CR 504.1: the draw step; CR 604.1: a static ability of the permanent, lost with its abilities). The subject is the controller of the permanent, whose draw step
 * is skipped. Not read: another player or step ("skip an opponent's draw step", "skip your upkeep step"), a duration or a condition, "skip your next draw step", and more words after it.
 */
export const STATIC_SKIP_YOUR_DRAW_STEP = defineRule<IrStatic>({
  id: 'static.skip-your-draw-step',
  family: 'static',
  leading: ['skip'],
  cites: [
    'CR 614.10 (Replacement Effects)',
    'CR 504.1 (Draw Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['Skip your draw step.'],
  rejects: [
    'Skip your draw step',
    'Skip your upkeep step.',
    'Skip your next draw step.',
    "Skip target player's draw step.",
    'Skip your draw step until end of turn.',
    'Skip your draw step and your upkeep step.',
    'Skip your draw steps.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/skip your draw step\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.skip-your-draw-step',
        subjectNoun('you', 'you', { start: pos, end: r.pos }, 'static.skip-your-draw-step'),
        [{ kind: 'skipsDrawStep' }],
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
  STATIC_SKIP_YOUR_DRAW_STEP,
].map(quietly);
