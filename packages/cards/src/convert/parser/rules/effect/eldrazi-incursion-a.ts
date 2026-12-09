/**
 * Effect rules of group A of the Eldrazi Incursion deck (issue 115): restrictions on the mana of a mana ability. "Spend this mana only to cast colorless Eldrazi spells or activate
 * abilities of colorless Eldrazi." (Eldrazi Temple) and "Spend this mana only to cast a spell with devoid." (Corrupted Crossroads). Each says something about the mana ability before
 * it: the lowering of that ability gives the engine its `spendOnly`; anywhere else it is read and not run.
 */
import { fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrFilter, IrFlag, IrNoun, Span } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

function flag(rule: string, span: Span): IrFlag {
  return { kind: 'flag', value: true, span, rule };
}

/** "colorless Eldrazi": colorless and of creature types, nothing else (no card type, controller or quality). */
const colorlessKind = (filter: IrFilter): boolean =>
  filter.colorless === true &&
  filter.subtypes !== undefined &&
  filter.subtypes.length > 0 &&
  Object.keys(filter).every((k) => ['colorless', 'subtypes', 'raw'].includes(k));

const sameSubtypes = (a: IrFilter, b: IrFilter): boolean =>
  JSON.stringify([...(a.subtypes ?? [])].sort()) === JSON.stringify([...(b.subtypes ?? [])].sort());

/**
 * `effect.spend-only-colorless-kind`: "Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi." (Eldrazi Temple; CR 106.6: a mana ability
 * may restrict what its mana can be spent on; CR 105.2c: a colorless object has no color; CR 109.2: "colorless Eldrazi", with no word "card", "spell" or "source", are permanents on the
 * battlefield). The spells are colorless and of the creature type; the abilities, when named, are of colorless permanents of the same creature type. Not read: a card type ("colorless
 * creature spells"), another creature type for the abilities, colored permanents, a controller.
 */
export const EFFECT_SPEND_ONLY_COLORLESS_KIND = defineRule<Clauses>({
  id: 'effect.spend-only-colorless-kind',
  family: 'effect',
  leading: ['spend'],
  cites: [
    'CR 106.6 (Mana)',
    'CR 105.2c (Colors)',
    'CR 109.2 (Objects)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    'spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi',
    'spend this mana only to cast colorless Eldrazi spells',
  ],
  rejects: [
    'spend this mana only to cast colorless creature spells',
    'spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Elves',
    'spend this mana only to cast colorless Eldrazi spells or activate abilities of Eldrazi',
    'spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi you control',
    'spend this mana only to cast colorless Eldrazi spells or activate abilities',
    'spend this mana only to cast colorless Eldrazi spell',
    'spend this mana only to cast Eldrazi spells or activate abilities of colorless Eldrazi',
    'spend this mana only to cast colorless Eldrazi spells and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.spend-only-colorless-kind';
    const head = literal('spend this mana only to cast ')(ctx, pos);
    if (!head.ok) return head;
    const spells = spanned(map(permanentPhrase(false, 'all'), withoutZone))(ctx, head.pos);
    if (!spells.ok) return spells;
    if (!colorlessKind(spells.value.value)) return fail(ctx, pos);
    const word = literal(' spells')(ctx, spells.pos);
    if (!word.ok) return word;
    const abilities = optional(
      sequence(
        literal(' or activate abilities of '),
        spanned(map(permanentPhrase(true, 'all'), withoutZone)),
      ),
      null,
    )(ctx, word.pos);
    if (!abilities.ok) return abilities;
    const named = abilities.value?.[1];
    if (
      named !== undefined &&
      (!colorlessKind(named.value) || !sameSubtypes(named.value, spells.value.value))
    ) {
      return fail(ctx, pos);
    }
    const end = abilities.pos;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: spells.value.value,
      upTo: false,
      plural: true,
      other: false,
      span: { start: spells.value.span.start, end: word.pos },
      rule: id,
    };
    const also = { start: word.pos, end };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'spendOnly',
          {
            spells: noun,
            ...(named === undefined
              ? {}
              : { alsoAbilities: flag(id, also), abilitiesOfPermanents: flag(id, also) }),
          },
          { start: pos, end },
        ),
      ],
      pos: end,
    };
  },
});

/**
 * `effect.spend-only-devoid`: "Spend this mana only to cast a spell with devoid." (Corrupted Crossroads; CR 106.6; CR 702.114a: devoid is a keyword the spell has). The mana can pay
 * for a spell with devoid and nothing else; a colorless spell without devoid does not do (the card's ruling). Not read: another keyword, "spells with devoid", an ability.
 */
export const EFFECT_SPEND_ONLY_DEVOID = defineRule<Clauses>({
  id: 'effect.spend-only-devoid',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 702.114a (Devoid)', 'CR 605.1a (Mana Abilities)'],
  examples: ['spend this mana only to cast a spell with devoid'],
  rejects: [
    'spend this mana only to cast a spell with flying',
    'spend this mana only to cast spells with devoid',
    'spend this mana only to cast a creature spell with devoid',
    'spend this mana only to cast a spell with devoid or activate abilities',
    'spend this mana only to cast a spell with devoid and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast a spell with devoid(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'effect.spend-only-devoid';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { devoid: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.spend-only-multicolored`: "Spend this mana only to cast a multicolored spell." (Obsidian Obelisk; CR 106.6; CR 105.2b: multicolored is two or more colors). The mana can pay
 * for a spell that has two or more colors and nothing else. Not read: "multicolored spells" with another word, a creature or a type of spell, an ability.
 */
export const EFFECT_SPEND_ONLY_MULTICOLORED = defineRule<Clauses>({
  id: 'effect.spend-only-multicolored',
  family: 'effect',
  leading: ['spend'],
  cites: ['CR 106.6 (Mana)', 'CR 105.2b (Color)', 'CR 605.1a (Mana Abilities)'],
  examples: ['spend this mana only to cast a multicolored spell'],
  rejects: [
    'spend this mana only to cast a monocolored spell',
    'spend this mana only to cast a multicolored creature spell',
    'spend this mana only to cast a multicolored spell or activate abilities',
    'spend this mana only to cast a multicolored spell and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/spend this mana only to cast a multicolored spell(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const id = 'effect.spend-only-multicolored';
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'spendOnly', { multicolored: flag(id, span) }, span)],
      pos: r.pos,
    };
  },
});

export const ELDRAZI_INCURSION_A_EFFECT_RULES = [
  EFFECT_SPEND_ONLY_COLORLESS_KIND,
  EFFECT_SPEND_ONLY_DEVOID,
  EFFECT_SPEND_ONLY_MULTICOLORED,
].map(quietly);
