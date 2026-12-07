/**
 * Trigger rule: "you or a permanent you control becomes the target of a spell or ability an opponent controls" (Unsettled Mariner).
 */
import { literal, map, pattern, quiet, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';
const RULE = 'trigger.you-or-permanent-becomes-target';

/**
 * `trigger.you-or-permanent-becomes-target`: "you or a permanent you control becomes the target of a spell or ability an opponent controls" (CR 603.2, 601.2c, 115.1: a player and a
 * permanent are both things a spell or ability can target; the trigger is one for either). The engine's `becomesTarget` of the permanent with `orYou` and an opponent as the one
 * who controls the spell or ability. Not read: a spell or an ability alone, no opponent, another group than your own permanents, a player's permanent of another controller, "or"
 * with another subject.
 */
export const TRIGGER_YOU_OR_PERMANENT_BECOMES_TARGET = defineRule<IrTrigger>({
  id: RULE,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 601.2c (Casting Spells)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'you or a permanent you control becomes the target of a spell or ability an opponent controls',
    'you or a creature you control becomes the target of a spell or ability an opponent controls',
  ],
  rejects: [
    'you or a permanent you control becomes the target of a spell or ability',
    'you or a permanent you control becomes the target of a spell an opponent controls',
    'you or a permanent you control becomes the target of an ability an opponent controls',
    'you or a permanent becomes the target of a spell or ability an opponent controls',
    'you or a permanent an opponent controls becomes the target of a spell or ability an opponent controls',
    'a permanent you control becomes the target of a spell or ability an opponent controls',
    'you or a permanent you control becomes the target of a spell or ability an opponent controls or attacks',
    'you or a permanent you control become the target of a spell or ability an opponent controls',
  ],
  parse: (ctx, pos) => {
    // Quiet: the other triggers that start with "you" keep stopping where they always did.
    const r = quiet(
      sequence(
        literal('you or a '),
        spanned(
          satisfy(
            map(permanentPhrase(false, 'all'), withoutZone),
            (filter) => filter.controller === 'you',
          ),
        ),
        pattern(
          new RegExp(
            ` becomes the target of a spell or ability( an opponent controls)${NOT_IN_WORD}(?! (?:and|or)\\b)`,
            'iu',
          ),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, group] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'becomesTarget',
        subject: makeNoun(RULE, group.span, 'a', group.value),
        actor: makeNoun(RULE, span, 'eachOpponent', { raw: 'an opponent' }),
        orYou: true,
        args: {},
        span,
        rule: RULE,
      },
      pos: r.pos,
    };
  },
});

export const YOU_OR_PERMANENT_TARGETED_TRIGGER_RULES = [TRIGGER_YOU_OR_PERMANENT_BECOMES_TARGET];
