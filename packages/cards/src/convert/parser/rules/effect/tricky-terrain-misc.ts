/**
 * Effect rules of the Tricky Terrain deck (issue 117), miscellaneous group: a land that becomes a creature whose size is the X of its own activation (Lair of the Hydra).
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type {
  IrAmount,
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrFilter,
  IrFlag,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

const X_ID = 'effect.lead-becomes-land-creature-ability-x';

/**
 * `effect.lead-becomes-land-creature-ability-x`: "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a land." (Lair of the Hydra, CR 107.3a, 602.2b, 611.2a, 613.1d, 613.1e,
 * 613.4b, 205.1b): the land creature of `effect.lead-becomes-land-creature-where-x` whose X is the X announced for the activated ability that has the effect (its cost has an {X}; "X can't be
 * 0" is the restriction `restriction.x-not-zero`). No keyword, no "where X is". Only `~` itself. Not read: another duration, another subject, a number for the power and toughness, a
 * "where X is" (the other rule), no color, no creature type, a keyword, "that's still a land", the second sentence left out.
 */
export const EFFECT_LEAD_BECOMES_LAND_CREATURE_ABILITY_X = defineRule<Clauses>({
  id: X_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 107.3a (Numbers and Symbols)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    "until end of turn, ~ becomes an X/X green Hydra creature. It's still a land",
    'Until end of turn, ~ becomes an X/X green Hydra creature. It’s still a land',
    "Until end of turn, ~ becomes an X/X blue and red Elemental creature. It's still a land",
  ],
  rejects: [
    'Until end of turn, ~ becomes an X/X green Hydra creature.',
    "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a planeswalker",
    "Until end of turn, ~ becomes a 3/3 green Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/Y green Hydra creature. It's still a land",
    "Until your next turn, ~ becomes an X/X green Hydra creature. It's still a land",
    "Until end of turn, target land becomes an X/X green Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/X Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/X green creature. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature with reach. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature, where X is your life. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a land and you draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes an X/X '),
      spanned(
        pattern(
          /(white|blue|black|red|green)(?: and (white|blue|black|red|green))?(?![\p{L}\p{N}]) /iu,
        ),
      ),
      spanned(CREATURE_TYPE_LIST),
      pattern(/ creature\. It['’]s still a land(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , colorWords, types] = r.value;
    const colors = [colorWords.value[1], colorWords.value[2]]
      .filter((c): c is string => c !== undefined)
      .map((c) => c.toLowerCase());
    if (new Set(colors).size !== colors.length) return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: 0,
      toughness: 0,
      x: true,
      span: types.span,
      rule: X_ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: X_ID,
    };
    const colorSpec: IrColorSpec = { kind: 'colorSpec', colors, span: colorWords.span, rule: X_ID };
    const becomes: IrClause = {
      ...makeClause(
        X_ID,
        'becomes',
        { objects: subject, types: typeList, colors: colorSpec, basePt },
        types.span,
      ),
      duration,
    };
    return { ok: true, value: [becomes], pos: r.pos };
  },
});

const TARGET_X_ID = 'effect.lead-becomes-target-creature-where-x';

/**
 * `effect.lead-becomes-target-creature-where-x`: "Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is twice the
 * number of Gates you control." (Sage of the Maze, CR 107.3c, 611.2a, 613.1d, 613.1f, 613.4b, 205.1b): the target keeps its types and gains the creature type and the card type creature, with
 * base power and toughness X/X (X the amount the sentence defines, worked out as the effect resolves, CR 608.2h) and the keywords. One target, the same for every part (CR 115.1). Not read:
 * another duration, a plural target, a number for the power and toughness, no "where", a definition `amount.where-x` does not read, no creature type, no keyword, no "in addition to its other
 * types" (that would replace the types), a color.
 */
export const EFFECT_LEAD_BECOMES_TARGET_CREATURE_WHERE_X = defineRule<Clauses>({
  id: TARGET_X_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is the number of Zombies you control',
  ],
  rejects: [
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types.',
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types',
    'Until end of turn, target land you control becomes a 3/3 Citizen creature with haste in addition to its other types, where X is twice the number of Gates you control',
    'Until your next turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X creature with haste in addition to its other types, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X Citizen creature in addition to its other types, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is your life',
    'Until end of turn, ~ becomes an X/X Citizen creature with haste in addition to its other types, where X is twice the number of Gates you control',
    'Until end of turn, target land you control becomes an X/X Citizen creature with haste in addition to its other types, where X is twice the number of Gates you control and you draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes an X/X '),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      pattern(/ in addition to (?:its|his|her|their) other types(?![\p{L}\p{N}])/iu),
      literal(', '),
      spanned(family<IrAmount>('amount', { only: ['amount.where-x'] })),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , types, , keywords, , , defined] = r.value;
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: 0,
      toughness: 0,
      amount: defined.value,
      span: defined.span,
      rule: TARGET_X_ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: TARGET_X_ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(
          TARGET_X_ID,
          'becomes',
          { objects: subject, types: typeList, basePt },
          types.span,
        ),
        duration,
        connector: 'and' as const,
      },
    ];
    keywords.value.forEach((name, i) => {
      const keyword = {
        kind: 'keywordName' as const,
        name,
        span: keywords.span,
        rule: TARGET_X_ID,
      };
      clauses.push({
        ...makeClause(TARGET_X_ID, 'grantKeyword', { objects: subject, keyword }, keywords.span),
        duration,
        ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const MILLED_ID = 'effect.put-any-number-from-among-milled-tapped';

/**
 * `effect.put-any-number-from-among-milled-tapped`: "Put any number of land cards from among them onto the battlefield tapped." (Rampant Frogantua, CR 608.2c, 608.2d, 110.2a, 400.7j): none
 * or as many of the cards the mill before it put into the graveyard as the player chooses, of the card type named, onto the battlefield tapped, under their control. The lowering refuses
 * it after any instruction but a mill ("them" is the cards that instruction moved). Not read: a number, "up to", "you may", another place, a second card type, no "tapped", "and attacking",
 * "those cards", a second instruction in the same sentence.
 */
export const EFFECT_PUT_ANY_NUMBER_FROM_AMONG_MILLED_TAPPED = defineRule<Clauses>({
  id: MILLED_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 400.7j (Objects)',
  ],
  examples: [
    'put any number of land cards from among them onto the battlefield tapped',
    'Put any number of creature cards from among them onto the battlefield tapped',
  ],
  rejects: [
    'put any number of land cards from among them onto the battlefield',
    'put any number of land cards from among them onto the battlefield tapped and attacking',
    'put any number of land cards from among them into your hand',
    'put up to two land cards from among them onto the battlefield tapped',
    'put two land cards from among them onto the battlefield tapped',
    'put any number of land cards from among those cards onto the battlefield tapped',
    'put any number of instant cards from among them onto the battlefield tapped',
    'put any number of land cards from among them onto the battlefield tapped and draw a card',
    'you may put any number of land cards from among them onto the battlefield tapped',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('put any number of '),
      map(
        pattern(/(artifact|creature|enchantment|land|planeswalker) cards(?![\p{L}\p{N}])/iu),
        (m) => (m[1] ?? '').toLowerCase(),
      ),
      literal(' from among them onto the battlefield tapped'),
      pattern(/(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const type = r.value[1];
    const span = { start: pos, end: r.pos };
    const filter: IrFilter = { types: [type], card: true, raw: type };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      span,
      rule: MILLED_ID,
    };
    const tapped: IrFlag = { kind: 'flag', value: true, span, rule: MILLED_ID };
    return {
      ok: true,
      value: [makeClause(MILLED_ID, 'putFromAmongMilled', { objects, tapped }, span)],
      pos: r.pos,
    };
  },
});

const THIS_FROM_HAND_ID = 'effect.put-this-card-from-hand-onto-battlefield';

/**
 * `effect.put-this-card-from-hand-onto-battlefield`: "Put this card from your hand onto the battlefield." (Talon Gates of Madara, CR 113.6b, 602.2, 110.2a): the card itself, from the hand
 * of its owner, onto the battlefield under the control of the player who activates the ability. The lowering reads it only as the whole effect of an ordinary activated ability, which then
 * works from the hand. Not read: "tapped", "attacking", another place or zone, "target", "a card", "from your graveyard", a second instruction in the same sentence.
 */
export const EFFECT_PUT_THIS_CARD_FROM_HAND_ONTO_BATTLEFIELD = defineRule<Clauses>({
  id: THIS_FROM_HAND_ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 113.6b (Abilities)',
    'CR 602.2 (Activating Activated Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'put this card from your hand onto the battlefield',
    'Put this card from your hand onto the battlefield',
  ],
  rejects: [
    'put this card from your hand onto the battlefield tapped',
    'put this card from your graveyard onto the battlefield',
    'put this card from your hand into your graveyard',
    'put a card from your hand onto the battlefield',
    'put target card from your hand onto the battlefield',
    'put this card from your hand onto the battlefield and draw a card',
    'put this card from your hand onto the battlefield under your control',
    'put this card from a hand onto the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /put this card from your hand onto the battlefield(?![\p{L}\p{N}])(?!\s+(?:tapped|and|then|under)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(THIS_FROM_HAND_ID, 'putThisFromHand', {}, span)],
      pos: r.pos,
    };
  },
});

export const TRICKY_TERRAIN_MISC_EFFECT_RULES = [
  EFFECT_LEAD_BECOMES_LAND_CREATURE_ABILITY_X,
  EFFECT_LEAD_BECOMES_TARGET_CREATURE_WHERE_X,
  EFFECT_PUT_ANY_NUMBER_FROM_AMONG_MILLED_TAPPED,
  EFFECT_PUT_THIS_CARD_FROM_HAND_ONTO_BATTLEFIELD,
];
