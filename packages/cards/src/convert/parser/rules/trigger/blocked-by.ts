/**
 * Trigger rules of "Whenever a creature blocks ~, ..." (Extraction Integrant, CR 509.3d, 603.2): `trigger.creature-blocks-self`, and of its other wordings, "Whenever ~ becomes blocked by a
 * creature" and "Whenever ~ blocks or becomes blocked by a nonblack creature" (Gorgon Recluse, CR 509.3b, 509.3d, 603.2c).
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun, objectSubject } from './subjects';

const ID = 'trigger.creature-blocks-self';

/**
 * `trigger.creature-blocks-self`: "a creature blocks ~", "a creature an opponent controls blocks ~" (CR 509.3d: it triggers once for each creature declared as a blocker of the
 * permanent, so two blockers are two occurrences, as "~ becomes blocked by a creature" does). The IR event is `blockedBy`: the subject is the blocker (the object "that creature"
 * of the body names) and the permanent blocked is `~` itself. The engine's `becomesBlockedBy` of `this` with the blocker's filter. Not read: "another creature", "~ blocks a
 * creature" (the other direction, CR 509.3b), a blocked permanent that is not `~`, a plural subject.
 */
export const TRIGGER_CREATURE_BLOCKS_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a', 'an'],
  cites: ['CR 509.3d (Declare Blockers Step)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'a creature blocks ~',
    'a creature an opponent controls blocks ~',
    'a creature you control blocks ~',
  ],
  rejects: [
    'another creature blocks ~',
    '~ blocks a creature',
    'a creature blocks',
    'a creature blocks it',
    'a creature blocks equipped creature',
    'creatures block ~',
    'a creature blocked ~',
    'a creature blocks ~ and draw a card',
    '~ blocks ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Not "another creature blocks ~": the word says more than the engine's filter does.
      satisfy(objectSubject(ID), (n) => !n.other),
      literal(' blocks ~'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'blockedBy',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const BECOMES_ID = 'trigger.becomes-blocked-by';

/**
 * `trigger.becomes-blocked-by`: "~ becomes blocked by a creature", "~ becomes blocked by a nonblack creature" (CR 509.3d: it triggers once for each creature declared as a blocker of the
 * permanent, so two blockers are two occurrences). The same event as "a creature blocks ~": the engine's `becomesBlockedBy` of `this` with the blocker's filter, and "that creature" of the
 * body is the blocker. Not read: another subject than `~`, "another creature", a plural, "becomes blocked" alone (CR 509.3c, a different event).
 */
export const TRIGGER_BECOMES_BLOCKED_BY = defineRule<IrTrigger>({
  id: BECOMES_ID,
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 509.3d (Declare Blockers Step)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    '~ becomes blocked by a creature',
    '~ becomes blocked by a nonblack creature',
    '~ becomes blocked by a creature with flying',
  ],
  rejects: [
    '~ becomes blocked',
    '~ becomes blocked by',
    '~ becomes blocked by another creature',
    '~ becomes blocked by creatures',
    '~ becomes blocked by a creature and',
    '~ become blocked by a creature',
    '~ becomes blocked by ~',
    'a creature becomes blocked by a creature',
    '~ is blocked by a creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      literal(' becomes blocked by '),
      satisfy(objectSubject(BECOMES_ID), (n) => !n.other),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , subject] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'blockedBy',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: BECOMES_ID,
      },
      pos: r.pos,
    };
  },
});

const EITHER_ID = 'trigger.blocks-or-becomes-blocked-by';

/**
 * `trigger.blocks-or-becomes-blocked-by`: "~ blocks or becomes blocked by a nonblack creature" (Gorgon Recluse; CR 509.3b, 509.3d, 603.2c): one ability that triggers for either event, so
 * each is an engine ability of its own with the same body, as for `trigger.or`: the engine's `becomesBlockedBy` of `this` and its `blocks` with `blocksCreature` and a `blockedFilter`,
 * both of the creature the noun describes. "That creature" of the body is the other creature of the combat (the blocker, or the attacker blocked), the engine's `triggerSources`. The
 * first event is the blocker one, whose subject is that other creature. Not read: another subject than `~`, "another creature", a plural, the events the other way round or with
 * another event ("blocks or attacks"), "blocks or becomes blocked" with no creature named.
 */
export const TRIGGER_BLOCKS_OR_BECOMES_BLOCKED_BY = defineRule<IrTrigger>({
  id: EITHER_ID,
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 509.3b (Declare Blockers Step)',
    'CR 509.3d (Declare Blockers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    '~ blocks or becomes blocked by a nonblack creature',
    '~ blocks or becomes blocked by a creature',
    '~ blocks or becomes blocked by a green creature',
  ],
  rejects: [
    '~ blocks or becomes blocked',
    '~ blocks or becomes blocked by',
    '~ blocks or becomes blocked by another creature',
    '~ blocks or becomes blocked by creatures',
    '~ blocks or becomes blocked by a creature or',
    '~ blocks or becomes blocked by a creature and',
    '~ becomes blocked by or blocks a creature',
    '~ becomes blocked by a creature or blocks',
    '~ attacks or becomes blocked by a creature',
    'a creature blocks or becomes blocked by a creature',
    '~ block or become blocked by a creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      literal(' blocks or becomes blocked by '),
      satisfy(objectSubject(EITHER_ID), (n) => !n.other),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , other] = r.value;
    const span = { start: pos, end: r.pos };
    const blocks: IrTrigger = {
      kind: 'trigger',
      event: 'blocks',
      subject: makeNoun(EITHER_ID, self.span, 'self', { raw: '~' }),
      args: {},
      blocksCreature: true,
      blockedCreature: other,
      span,
      rule: EITHER_ID,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'blockedBy',
        subject: other,
        args: {},
        alternatives: [blocks],
        span,
        rule: EITHER_ID,
      },
      pos: r.pos,
    };
  },
});

export const BLOCKED_BY_TRIGGER_RULES = [
  TRIGGER_CREATURE_BLOCKS_SELF,
  TRIGGER_BECOMES_BLOCKED_BY,
].map(quietly);

/** The rule that starts like `trigger.or` ("~ blocks or becomes blocked"), which stops before the rest: it comes before it. */
export const BLOCKS_OR_BLOCKED_BY_TRIGGER_RULES = [TRIGGER_BLOCKS_OR_BECOMES_BLOCKED_BY].map(
  quietly,
);
