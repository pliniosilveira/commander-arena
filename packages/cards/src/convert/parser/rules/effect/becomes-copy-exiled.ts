/**
 * Effect rule of the Science! deck (Curie, Emergent Intelligence): a permanent that becomes a copy of the creature a cost exiled, with an ability of its own besides.
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-copy-of-exiled-with-quoted-ability';

/**
 * `effect.becomes-copy-of-exiled-with-quoted-ability`: "~ becomes a copy of the exiled creature, except it has \"Whenever this creature deals combat damage to a player, draw cards equal to
 * its base power.\"" (Curie, Emergent Intelligence; CR 707.2, 707.9b, 613.2a, 400.7j: a layer 1 effect, with no duration, that gives this permanent the copiable values of the creature the
 * cost of the ability exiled, as it last was on the battlefield, so what it was copying too, and a triggered ability in quotes besides). The engine's `becomeCopy` of `~` with `abilities`.
 * Only `~` itself, "the exiled creature", and one triggered ability in quotes that closes the sentence. Not read: another subject or copied object, a duration, another exception, an
 * activated or a static ability in quotes, text after the quote.
 */
export const EFFECT_BECOMES_COPY_OF_EXILED_WITH_QUOTED_ABILITY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 400.7j (Zone Changes)',
  ],
  examples: [
    '~ becomes a copy of the exiled creature, except it has "Whenever ~ deals combat damage to a player, draw cards equal to its base power."',
    '~ becomes a copy of the exiled creature, except it has "When ~ dies, draw a card."',
  ],
  rejects: [
    '~ becomes a copy of the exiled creature, except it has "When ~ dies, draw a card.".',
    '~ becomes a copy of the exiled creature, except it has "When ~ dies, draw a card"',
    '~ becomes a copy of the exiled creature, except it has "{T}: Draw a card."',
    '~ becomes a copy of the exiled creature, except it has "Creatures you control get +1/+1."',
    '~ becomes a copy of the exiled creature, except it has haste',
    '~ becomes a copy of the exiled creature until end of turn, except it has "When ~ dies, draw a card."',
    '~ becomes a copy of the exiled card, except it has "When ~ dies, draw a card."',
    '~ becomes a copy of target creature, except it has "When ~ dies, draw a card."',
    '~ becomes a copy of the exiled creature, except it has "When ~ dies, draw a card." Draw a card.',
    'it becomes a copy of the exiled creature, except it has "When ~ dies, draw a card."',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      spanned(literal(' becomes a copy of the exiled creature, except it has ')),
    )(ctx, pos);
    if (!head.ok) return head;
    const [objects, exiled] = head.value;
    const quoted = readQuotedAbility(ctx, head.pos, { mana: false });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const clause = makeClause(
      ID,
      'becomeCopyOfExiled',
      {
        objects,
        of: { kind: 'flag', value: true, span: exiled.span, rule: ID },
        addTriggered: quoted.value,
      },
      span,
    );
    return { ok: true, value: [clause], pos: quoted.pos };
  },
});

export const BECOMES_COPY_EXILED_EFFECT_RULES = [EFFECT_BECOMES_COPY_OF_EXILED_WITH_QUOTED_ABILITY];
