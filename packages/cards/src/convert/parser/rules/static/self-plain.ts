/**
 * `static.self-plain`: "~ has double strike.", "~ gets +1/+1 and has menace.", "~ gets +0/+1 and has vigilance." (CR 604.1, 613.4c, 702: a static ability of the permanent itself, with no
 * condition of its own). It is read where a label gives the condition: "Max speed — ~ has double strike." (CR 702.178a), which `parse-face` gates with the speed of the controller. The
 * subject and what it gets or has are the units of the conditional statics (`selfGrant`). Not read: another subject, "until end of turn", a second sentence, a condition after the statement.
 */
import { fail, pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { unit } from './grants';

const SELF = unit(['noun.self'], 'selfGrant');

export const STATIC_SELF_PLAIN = defineRule<IrStatic>({
  id: 'static.self-plain',
  family: 'static',
  leading: ['~'],
  cites: ['CR 604.1 (Handling Static Abilities)', 'CR 613.4c (Layer 7)', 'CR 702.178a (Max speed)'],
  examples: [
    '~ has double strike.',
    '~ gets +1/+1 and has menace.',
    '~ gets +0/+1 and has vigilance.',
    '~ has deathtouch and haste.',
    '~ has lifelink.',
  ],
  rejects: [
    '~ has double strike',
    '~ has double strike until end of turn.',
    '~ has double strike. Draw a card.',
    'Enchanted creature has double strike.',
    '~ has double strike as long as you control a Forest.',
    '~ has a banana.',
  ],
  parse: (ctx, pos) => {
    const read = SELF(ctx, pos);
    if (!read.ok) return read;
    // Only what it gets and has: a restriction ("can't block"), a protection and the rest are the statements of other rules.
    const plain = read.value.effects.every(
      (e) => e.kind === 'pt' || (e.kind === 'grantKeyword' && e.params === undefined),
    );
    if (!plain) return fail(ctx, pos);
    const end = pattern(/\./u)(ctx, read.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: read.value.noun,
        effects: read.value.effects,
        span: { start: pos, end: end.pos },
        rule: 'static.self-plain',
      },
      pos: end.pos,
    };
  },
});

export const SELF_PLAIN_STATIC_RULES = [STATIC_SELF_PLAIN];
