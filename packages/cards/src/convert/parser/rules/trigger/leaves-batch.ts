/**
 * Trigger rule of the Mishra's Burnished Banner deck (group D, Oni-Cult Anvil): "whenever one or more artifacts you control leave the battlefield during your turn" (a batch of
 * permanents leaving, CR 603.10a, 603.2c, 603.6c). What the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, literal, map, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/**
 * `trigger.leaves-batch`: "one or more artifacts you control leave the battlefield", "one or more other creatures you control leave the battlefield during your turn" (CR 603.10a,
 * 603.2c, 603.6c: the permanents that leave together are one event, and the ability triggers once for them; CR 603.2: "during your turn" is the controller's turn; CR 700.4:
 * "without dying" is any zone but a graveyard). The permanents are a
 * plural group of the controller's; the engine's `leavesBatch`, with the filter of the group as they were on the battlefield. One permanent leaving is `trigger.leaves`.
 */
export const TRIGGER_LEAVES_BATCH = defineRule<IrTrigger>({
  id: 'trigger.leaves-batch',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 700.4 (General)',
  ],
  examples: [
    'one or more artifacts you control leave the battlefield during your turn',
    'one or more artifacts you control leave the battlefield',
    'one or more other creatures you control leave the battlefield',
    // Dour Port-Mage (CR 700.4): to any zone but a graveyard.
    'one or more other creatures you control leave the battlefield without dying',
  ],
  rejects: [
    'one or more artifacts you control leaves the battlefield',
    'one or more artifact you control leave the battlefield',
    'one or more artifacts an opponent controls leave the battlefield',
    'one or more artifacts you control leave the battlefield during their turn',
    'one or more artifacts you control leave the battlefield during your turn or',
    'one or more artifacts you control die',
    'one or more other creatures you control leave the battlefield without dyingly',
    'two or more artifacts you control leave the battlefield',
    'an artifact you control leaves the battlefield',
  ],
  parse: (ctx, pos) => {
    // Quiet: "one or more creatures you control die" is another rule's, and stops where it always did.
    const r = quiet(
      sequence(
        literal('one or more '),
        optional(literal('other '), null),
        spanned(map(permanentPhrase(true, 'all'), withoutZone)),
        pattern(new RegExp(` leave the battlefield${NOT_IN_WORD}`, 'iu')),
        // CR 700.4 (Dour Port-Mage): "without dying": to any zone but a graveyard.
        optional(pattern(new RegExp(` without dying${NOT_IN_WORD}`, 'iu')), null),
        optional(
          pattern(new RegExp(` during your turn${NOT_IN_WORD}(?!\\s+or${NOT_IN_WORD})`, 'iu')),
          null,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, other, group, , withoutDying, during] = r.value;
    // The group is the controller's: another controller is not a filter this event is read for.
    if (group.value.controller !== 'you') return fail(ctx, pos);
    const subject: IrNoun = {
      ...makeNoun('trigger.leaves-batch', group.span, 'a', group.value),
      plural: true,
      other: other !== null,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'leavesBatch',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.leaves-batch',
        ...(during === null ? {} : { duringTurn: 'you' as const }),
        ...(withoutDying === null ? {} : { withoutDying: true as const }),
      },
      pos: r.pos,
    };
  },
});

export const LEAVES_BATCH_TRIGGER_RULES = [TRIGGER_LEAVES_BATCH];
