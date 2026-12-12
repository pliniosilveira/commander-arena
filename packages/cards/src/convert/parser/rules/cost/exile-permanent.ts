/**
 * Cost of the Jump Scare! deck (issue #108), Primordial Mist: "Exile a face-down permanent you control face up" (CR 118.3, 406.3, 708.9, 602.2b).
 */
import { fail, literal, map, pattern, satisfy } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';

/**
 * `cost.exile-face-down-permanent`: "Exile a face-down permanent you control face up" (CR 118.3: exiling a permanent is a cost, chosen as the ability is activated; CR 406.3: exiled
 * cards are face up by default; CR 708.9: a face-down permanent that leaves the battlefield is revealed). One permanent of the player's own that is face down; the card it
 * becomes in exile is what "that card" names in the effect. The engine's `exilePermanent`, a cost of an ordinary activated ability. Not read: another number, a face-up
 * permanent, one an opponent controls, "exile ~", a card of the graveyard (`cost.exile-graveyard-cards`), a phrase without "face up" or with "face down".
 */
export const COST_EXILE_FACE_DOWN_PERMANENT = defineRule<IrCost>({
  id: 'cost.exile-face-down-permanent',
  family: 'cost',
  leading: ['exile'],
  cites: [
    'CR 118.3 (Costs)',
    'CR 406.3 (Exile)',
    'CR 708.9 (Face-Down Spells and Permanents)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: [
    'Exile a face-down permanent you control face up',
    'exile a face-down creature you control face up',
  ],
  rejects: [
    'Exile a face-down permanent you control',
    'Exile a face-down permanent you control face down',
    'Exile a face-up permanent you control face up',
    'Exile a permanent you control face up',
    'Exile a face-down permanent face up',
    'Exile a face-down permanent an opponent controls face up',
    'Exile two face-down permanents you control face up',
    'Exile a face-down permanent you control face up and',
    'Exile ~ face up',
  ],
  parse: (ctx, pos) => {
    const lead = literal('exile a ')(ctx, pos);
    if (!lead.ok) return lead;
    const phrase = satisfy(
      map(permanentPhrase(false, 'all'), withoutZone),
      (filter) => filter.controller === 'you' && filter.facing === 'down',
    )(ctx, lead.pos);
    if (!phrase.ok) return phrase;
    if (phrase.value.anyOf !== undefined) return fail(ctx, pos);
    const face = spanned(pattern(/ face up(?![\p{L}\p{N}-])/iu))(ctx, phrase.pos);
    if (!face.ok) return face;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: phrase.value,
      upTo: false,
      plural: false,
      other: false,
      span: { start: lead.pos, end: phrase.pos },
      rule: 'cost.exile-face-down-permanent',
    };
    return {
      ok: true,
      value: {
        kind: 'exilePermanent',
        what: noun,
        span: { start: pos, end: face.pos },
        rule: 'cost.exile-face-down-permanent',
      },
      pos: face.pos,
    };
  },
});

/**
 * `cost.exile-permanent-you-control`: "Exile another nontoken artifact creature you control" (Curie, Emergent Intelligence; CR 118.3, 406.3, 602.2b: exiling a permanent is a cost, chosen as
 * the ability is activated; "another" leaves out the permanent with the ability). One permanent of the player's own that the phrase describes, face up or not; the card it becomes in exile is
 * what the effect names. The engine's `exilePermanent`, a cost of an ordinary activated ability. Not read: a number, a permanent an opponent or no one controls, a face-down permanent
 * (`cost.exile-face-down-permanent`), "exile ~", a card of a graveyard, a phrase with "face up".
 */
export const COST_EXILE_PERMANENT_YOU_CONTROL = defineRule<IrCost>({
  id: 'cost.exile-permanent-you-control',
  family: 'cost',
  leading: ['exile'],
  cites: ['CR 118.3 (Costs)', 'CR 406.3 (Exile)', 'CR 602.2b (Activating Activated Abilities)'],
  examples: [
    'Exile another nontoken artifact creature you control',
    'exile a creature you control',
    'Exile an artifact you control',
  ],
  rejects: [
    'Exile another nontoken artifact creature',
    'Exile another nontoken artifact creature an opponent controls',
    'Exile two creatures you control',
    'Exile a face-down permanent you control',
    'Exile a creature card from your graveyard',
    'Exile target creature you control',
    'Exile ~',
    'Exile another nontoken artifact creature you control and',
    'Exile another nontoken artifact creature you control face up',
  ],
  parse: (ctx, pos) => {
    const lead = literal('exile ')(ctx, pos);
    if (!lead.ok) return lead;
    const noun = satisfy(
      family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
      (n) =>
        n.det === 'a' &&
        !n.plural &&
        n.count === undefined &&
        n.upTo !== true &&
        n.filter.controller === 'you' &&
        n.filter.facing === undefined &&
        n.filter.anyOf === undefined,
    )(ctx, lead.pos);
    if (!noun.ok) return fail(ctx, pos);
    // A face-up exile is the other rule's: this one ends the cost.
    if (/^ face (?:up|down)/iu.test(ctx.text.slice(noun.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'exilePermanent',
        what: noun.value,
        span: { start: pos, end: noun.pos },
        rule: 'cost.exile-permanent-you-control',
      },
      pos: noun.pos,
    };
  },
});

export const EXILE_PERMANENT_COST_RULES = [
  COST_EXILE_FACE_DOWN_PERMANENT,
  COST_EXILE_PERMANENT_YOU_CONTROL,
];
