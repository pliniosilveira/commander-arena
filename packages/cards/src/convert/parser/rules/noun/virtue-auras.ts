/**
 * "Enchant creature with another Aura attached to it" (Daybreak Coronet, CR 303.4a, 702.5a): the creatures that have an Aura attached to them besides the Aura itself. The engine's
 * `ObjectFilter.enchantedByOther`, read where the Aura is cast and again as state-based actions check it (CR 704.5m). Only the object of an enchant ability reads it.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

export const NOUN_CREATURE_WITH_ANOTHER_AURA = defineRule<IrNoun>({
  id: 'noun.creature-with-another-aura',
  family: 'noun',
  leading: ['creature'],
  cites: ['CR 303.4a (Auras)', 'CR 702.5a (Enchant)'],
  examples: ['creature with another Aura attached to it'],
  rejects: [
    'creature with an Aura attached to it',
    'creature with another Aura',
    'creature with another Aura attached to you',
    'creature with another Auras attached to it',
    'creature with another Equipment attached to it',
    'creatures with another Aura attached to it',
    'land with another Aura attached to it',
    'creature with another Aura attached to it.',
    'creature with another Aura attached to it and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `creature with another Aura attached to it${BOUNDARY}(?! (?:and|or)${BOUNDARY})`,
        'u',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        types: ['creature'],
        enchantedByOther: true,
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.creature-with-another-aura',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.auras-attached-to-your-permanents`: "Auras attached to permanents you control" (Umbra Mystic, CR 303.4, 109.4: the Auras, whoever controls them, whose host is a permanent
 * of the controller of the ability). A plural group of Auras; the engine's `subtypes: ['Aura']` with `attachedTo` a permanent that `controller: 'you'`. Not read: "an Aura", "Auras
 * attached to creatures you control", "Auras you control attached to ...", "Auras attached to permanents your opponents control", "Auras attached to permanents".
 */
export const NOUN_AURAS_ATTACHED_TO_YOUR_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.auras-attached-to-your-permanents',
  family: 'noun',
  leading: ['auras'],
  cites: ['CR 303.4 (Auras)', 'CR 109.4 (Objects and Players)'],
  examples: ['Auras attached to permanents you control'],
  rejects: [
    'Aura attached to a permanent you control',
    'Auras attached to creatures you control',
    'Auras you control attached to permanents you control',
    'Auras attached to permanents your opponents control',
    'Auras attached to permanents',
    'Auras attached to permanents you control or',
    'auras attached to permanents you',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `Auras attached to permanents you control${BOUNDARY}(?! (?:or|and)${BOUNDARY})`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        subtypes: ['Aura'],
        attachedTo: { kind: 'type', types: [], controller: 'you' },
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.auras-attached-to-your-permanents',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.aura-attached-to-self`: "an Aura attached to ~" (Three Dog, Galaxy News DJ; CR 303.4, 701.21a: an Aura is attached to the permanent it enchants). One Aura, of any controller,
 * that is attached to the permanent with the ability: the engine's `subtypes: ['Aura']` with `attachedTo` `source`. Not read: "an Aura you control attached to ~", "an Aura attached to it",
 * "an Aura attached to another creature", "Auras attached to ~", "an Aura attached to ~ and".
 */
export const NOUN_AURA_ATTACHED_TO_SELF = defineRule<IrNoun>({
  id: 'noun.aura-attached-to-self',
  family: 'noun',
  leading: ['an', 'a'],
  cites: ['CR 303.4 (Auras)', 'CR 701.21a (Sacrifice)'],
  examples: ['an Aura attached to ~'],
  rejects: [
    'an Aura you control attached to ~',
    'an Aura attached to it',
    'an Aura attached to another creature',
    'Auras attached to ~',
    'an Aura attached to ~ and',
    'an Aura attached to',
    'an Equipment attached to ~',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`an Aura attached to ~${BOUNDARY}(?! (?:and|or)${BOUNDARY})`, 'u'),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        subtypes: ['Aura'],
        attachedTo: { kind: 'source' },
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.aura-attached-to-self',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const VIRTUE_AURA_NOUN_RULES = [
  NOUN_CREATURE_WITH_ANOTHER_AURA,
  NOUN_AURAS_ATTACHED_TO_YOUR_PERMANENTS,
  NOUN_AURA_ATTACHED_TO_SELF,
];
