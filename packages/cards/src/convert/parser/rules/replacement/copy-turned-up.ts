/**
 * Replacement rule of the Faceless Menace deck (issue 202, Vesuvan Shapeshifter): "As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~
 * is turned face down, it becomes a copy of that creature, except it has \"At the beginning of your upkeep, you may turn ~ face down.\"" (CR 708.11, 707.9a, 707.9b, 611.2a.)
 */
import { fail, map, pattern } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { replacement } from './shared';

const ID = 'replacement.enters-or-turned-up-as-copy';

/**
 * `replacement.enters-or-turned-up-as-copy`: "As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a
 * copy of that creature, except it has \"<triggered ability>\"" (Vesuvan Shapeshifter; CR 708.11: the replacement applies as the permanent is turned face up too; 611.2a, 708.8: the copy
 * lasts until it is turned face down; 707.9a, 707.9b: the ability the exception names is part of its copiable values, and `~` in it is the copy). The engine's `entersAsCopy` with
 * `orTurnedFaceUp`, `untilTurnedFaceDown` and `addTriggered`. Not read: "enters" alone, another duration, no "if you do", "any" or "a" for "another", a controller named, a quoted
 * ability that is not a triggered one, a period after the closing quote, more text.
 */
export const REPLACEMENT_ENTERS_OR_TURNED_UP_AS_COPY = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 708.11 (Face-Down Spells and Permanents)',
    'CR 611.2a (Continuous Effects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 708.8 (Face-Down Spells and Permanents)',
  ],
  examples: [
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters the battlefield or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
  ],
  rejects: [
    'As ~ enters, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until end of turn, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. It becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters or is turned face up, you may choose a creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters or is turned face up, you may choose another creature you control. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down."',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "Draw a card."',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "Creatures you control get +1/+1."',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down.".',
    'As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn ~ face down." Draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /as ~ enters(?: the battlefield)? or is turned face up, you may choose another /iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, false), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // "another creature on the battlefield": no owner named.
    if (kind.value.value.controller !== undefined) return fail(ctx, pos);
    const lead = pattern(
      / on the battlefield\. if you do, until ~ is turned face down, it becomes a copy of that creature, except it has /iu,
    )(ctx, kind.pos);
    if (!lead.ok) return fail(ctx, pos);
    const quoted = readQuotedAbility(ctx, lead.pos, { mana: false, statics: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      other: true,
      span: kind.value.span,
      rule: ID,
    };
    const flag = (value: boolean) => ({ kind: 'flag' as const, value, span, rule: ID });
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: flag(false),
        addTriggered: quoted.value,
        untilFaceDown: flag(true),
        orTurnedUp: flag(true),
      },
      optional: true,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: quoted.pos };
  },
});

export const COPY_TURNED_UP_REPLACEMENT_RULES = [REPLACEMENT_ENTERS_OR_TURNED_UP_AS_COPY].map(
  quietly,
);
