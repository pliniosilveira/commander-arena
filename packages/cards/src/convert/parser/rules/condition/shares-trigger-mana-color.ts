/**
 * "that creature shares a color with the mana that land produced" (C.A.M.P., CR 105.1, 106.12, 608.2c): a test of the colors of the permanent an earlier instruction of the text named,
 * against the mana the permanent tapped for mana made, which the trigger of "Whenever fortified land is tapped for mana" carries. The engine's `objectMatches` with
 * `sharesColorWithTriggerMana`, in a `conditional` effect.
 */
import { pattern } from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.shares-trigger-mana-color`: "that creature shares a color with the mana that land produced", "that permanent shares a color with the mana that permanent produced". Not read: another
 * thing it shares ("a creature type", "a card type"), mana of another source ("the mana you spent"), a player or a card, the past tense, a plural, "it" and "~".
 */
export const CONDITION_SHARES_TRIGGER_MANA_COLOR = defineRule<IrCondition>({
  id: 'condition.shares-trigger-mana-color',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 105.1 (Colors)', 'CR 106.12 (Mana)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'that creature shares a color with the mana that land produced',
    'that permanent shares a color with the mana that permanent produced',
  ],
  rejects: [
    'that creature shares a color with the mana',
    'that creature shares a color with the mana that land produces',
    'that creature shares a creature type with the mana that land produced',
    'that creature shares a color with the mana you spent',
    'that card shares a color with the mana that land produced',
    'those creatures share a color with the mana that land produced',
    'it shares a color with the mana that land produced',
    'that creature shared a color with the mana that land produced',
    'that creature shares a color with the mana that land produced and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /that (creature|permanent) shares a color with the mana that (?:land|permanent) produced(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const subject = `that ${(r.value[1] ?? '').toLowerCase()}`;
    const that: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: subject },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + subject.length },
      rule: 'condition.shares-trigger-mana-color',
    };
    const filter: IrFilter = { sharesColorWithTriggerMana: true, raw: r.value[0] };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: that, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.shares-trigger-mana-color',
      },
      pos: r.pos,
    };
  },
});
