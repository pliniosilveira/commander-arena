/**
 * Replacement rule of the Buckle Up deck (issue 176, Imposter Mech): "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it
 * loses all other card types." (CR 614.12, 707.2, 707.9b, 205.1a, 702.122a: the permanent enters as a copy of a permanent of the kind, and its card types, its subtype Vehicle and its
 * Crew ability are part of its copiable values.)
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun, IrTypeList } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.enters-as-copy-except-vehicle';

/**
 * `replacement.enters-as-copy-except-vehicle`: "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card
 * types." The copy lasts for good (no duration is said). The permanents it may copy are those of the phrase, which names whose they are. The exception makes the copy exactly an artifact
 * (its creature types go with the creature type it loses) with the subtype Vehicle and a Crew ability of the power the text says (the engine's `entersAsCopy` with `setTypes`,
 * `addSubtypes` and a `crew` in `gains`). Not read: no owner named, "any" for "a", another card type or subtype, a crew power in words or 0, other exceptions, a duration, more text.
 */
export const REPLACEMENT_ENTERS_AS_COPY_EXCEPT_VEHICLE = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.1a (Type Line)',
    'CR 702.122a (Crew)',
  ],
  examples: [
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types.",
    'You may have ~ enter as a copy of a creature an opponent controls, except it’s a Vehicle artifact with crew 2 and it loses all other card types.',
    "You may have ~ enter as a copy of a creature you control, except it's a Vehicle artifact with crew 4 and it loses all other card types.",
  ],
  rejects: [
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew three and it loses all other card types.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 0 and it loses all other card types.",
    "You may have ~ enter as a copy of a creature, except it's a Vehicle artifact with crew 3 and it loses all other card types.",
    "You may have ~ enter as a copy of any creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle enchantment with crew 3 and it loses all other card types.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's an artifact with crew 3 and it loses all other card types.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other abilities.",
    "You may have ~ enter as a copy of a creature an opponent controls until end of turn, except it's a Vehicle artifact with crew 3 and it loses all other card types.",
    "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/you may have ~ enter as a copy of an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, false), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // "of a creature" with no owner named is any creature on the battlefield: another statement.
    if (kind.value.value.controller === undefined) return fail(ctx, pos);
    const tail = sequence(
      pattern(/, except it['’]s a Vehicle artifact with crew ([1-9]\d*)(?![\p{L}\p{N}])/iu),
      literal(' and it loses all other card types.'),
    )(ctx, kind.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value.span,
      rule: ID,
    };
    const setTypes: IrTypeList = {
      kind: 'typeList',
      subtypes: ['Vehicle'],
      cardTypes: ['artifact'],
      additive: false,
      span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: ID },
        setTypes,
        crew: { kind: 'number', value: Number(tail.value[0][1]), span },
      },
      optional: true,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const COPY_EXCEPT_VEHICLE_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_AS_COPY_EXCEPT_VEHICLE,
].map(quietly);
