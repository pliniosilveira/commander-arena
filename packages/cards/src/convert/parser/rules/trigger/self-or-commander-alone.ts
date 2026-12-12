/**
 * `trigger.self-or-commander-attacks-alone` (Ironsoul Enforcer): "~ or a commander you control attacks alone". One ability that triggers when this creature, or a commander its
 * controller controls, is the only creature declared as an attacker (CR 506.5, 603.2c). It lowers to one engine ability for each subject, as `trigger.or-subjects` does; the
 * second subject is read as "a commander other than this one" (`other`), so a creature that is its own controller's commander triggers once, not twice. Not read: another
 * controller ("an opponent controls"), another commander wording ("your commander", "another commander"), a third subject, a plural verb, "or" after the event.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { commanderSubject, makeNoun } from './subjects';

const ID = 'trigger.self-or-commander-attacks-alone';

export const TRIGGER_SELF_OR_COMMANDER_ATTACKS_ALONE = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 506.5 (Combat Phase)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 903.3 (Commander)',
  ],
  examples: ['~ or a commander you control attacks alone'],
  rejects: [
    '~ or a commander attacks alone',
    '~ or your commander attacks alone',
    '~ or another commander you control attacks alone',
    '~ or a commander an opponent controls attacks alone',
    '~ or a commander you control attacks',
    '~ or a commander you control attack alone',
    '~ or a commander you control attacks alone or dies',
    '~ or a commander you control attacks alone,',
    '~ attacks alone',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      literal(' or '),
      satisfy(
        commanderSubject(ID),
        (n) => !n.other && n.filter.commander === true && n.filter.controller === 'you',
      ),
      pattern(/ attacks alone(?![\p{L}\p{N},])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , commander] = r.value;
    const span = { start: pos, end: r.pos };
    const attacksAlone = (subject: IrNoun, alternatives?: readonly IrTrigger[]): IrTrigger => ({
      kind: 'trigger',
      event: 'attacks',
      subject,
      alone: true,
      ...(alternatives === undefined ? {} : { alternatives }),
      args: {},
      span,
      rule: ID,
    });
    return {
      ok: true,
      value: attacksAlone(makeNoun(ID, self.span, 'self', { raw: '~' }), [
        attacksAlone({ ...commander, other: true }),
      ]),
      pos: r.pos,
    };
  },
});

export const SELF_OR_COMMANDER_ALONE_TRIGGER_RULES = [TRIGGER_SELF_OR_COMMANDER_ATTACKS_ALONE].map(
  quietly,
);
