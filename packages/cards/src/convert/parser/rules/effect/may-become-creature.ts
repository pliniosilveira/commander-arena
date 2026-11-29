/**
 * Effect rule of the Planar Portal deck, dice group (Ebony Fly): an artifact that the controller may make a creature until end of turn, its size an amount the text defines.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrBasePt, IrClause, IrDuration, IrNoun, IrTypeList } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-may-become-artifact-creature';

/**
 * `effect.lead-may-become-artifact-creature`: "Until end of turn, you may have ~ become an X/X Insect artifact creature with flying, where X is the result." (Ebony Fly; CR 611.2a, 613.1d,
 * 613.1f, 613.4b, 205.1b, 107.3c, 608.2d): the controller chooses as the effect resolves whether the permanent becomes the creature, which has the artifact and creature card types in
 * addition to what it has, the creature types and keywords the text says, and base power and toughness X/X, X being the amount the text defines (read as the effect resolves). Only `~`
 * itself and only until end of turn. Not read: another duration, another subject, no "you may have", a number for the size, no definition of X, no creature type, no keyword, another
 * card type than "artifact creature".
 */
export const EFFECT_LEAD_MAY_BECOME_ARTIFACT_CREATURE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 107.3c (Numbers and Symbols)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'Until end of turn, you may have ~ become an X/X Insect artifact creature with flying, where X is the result',
    'until end of turn, you may have ~ become an X/X Dragon artifact creature with flying, where X is the number of creatures you control',
  ],
  rejects: [
    'Until end of turn, ~ becomes an X/X Insect artifact creature with flying, where X is the result',
    'Until end of turn, you may have ~ become an X/X Insect artifact creature with flying',
    'Until end of turn, you may have ~ become a 3/3 Insect artifact creature with flying, where X is the result',
    'Until end of turn, you may have ~ become an X/X artifact creature with flying, where X is the result',
    'Until end of turn, you may have ~ become an X/X Insect artifact creature, where X is the result',
    'Until end of turn, you may have ~ become an X/X Insect creature with flying, where X is the result',
    'Until end of turn, you may have ~ become an X/X Insect artifact creature with flying and haste, where X is the result',
    'Until your next turn, you may have ~ become an X/X Insect artifact creature with flying, where X is the result',
    'Until end of turn, you may have target artifact become an X/X Insect artifact creature with flying, where X is the result',
    'Until end of turn, you may have ~ become an X/X Insect artifact creature with flying, where X is your life',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', you may have '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' become an X/X '),
      spanned(CREATURE_TYPE_LIST),
      pattern(/ artifact creature with /iu),
      spanned(KEYWORD_WORDS),
      literal(', '),
      spanned(family<IrAmount>('amount', { only: ['amount.where-x'] })),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , types, , keywords, , defined] = r.value;
    // One keyword: the lowering grants it with the `grantKeyword` of the engine, which is one node for each.
    const [only, ...more] = keywords.value;
    if (only === undefined || more.length > 0) return fail(ctx, pos);
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['artifact', 'creature'],
      additive: true,
      span: types.span,
      rule: ID,
    };
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: 0,
      toughness: 0,
      amount: defined.value,
      span: defined.span,
      rule: ID,
    };
    const keyword = { kind: 'keywordName' as const, name: only, span: keywords.span, rule: ID };
    const clause: IrClause = {
      ...makeClause(
        ID,
        'mayBecomeCreature',
        { objects: subject, types: typeList, basePt, keyword },
        types.span,
      ),
      duration,
    };
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const MAY_BECOME_CREATURE_EFFECT_RULES = [EFFECT_LEAD_MAY_BECOME_ARTIFACT_CREATURE];
