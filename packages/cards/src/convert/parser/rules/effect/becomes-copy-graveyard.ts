/**
 * Effect rule of the Revenant Recon deck (Lazav, the Multifarious): a permanent that becomes a copy of a creature card of a graveyard, with exceptions.
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrClause, IrDuration, IrNoun } from '../../ir/types';
import { SIMPLE_KEYWORDS } from '../keyword/vocabulary';
import { defineRule, family, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause, single } from './operands';

const ID = 'effect.becomes-copy-of-graveyard-card';

/**
 * `effect.becomes-copy-of-graveyard-card`: "~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it's legendary in addition to its
 * other types, and it has this ability." (CR 707.2, 707.9a, 707.9b, 205.4a, 613.2a: a layer 1 effect with no end that gives this permanent the copiable values of the card as they
 * are when the ability resolves, except that it keeps its name, is also legendary, and has the ability that is resolving, so it can do the same again). The engine's `becomeCopy`
 * with `keepName`, `addSupertypes` and `withThisAbility`. Only `~` itself, only a creature card of your graveyard whose mana value is the X of the ability, only these three
 * exceptions in this order. Not read: a duration, another subject, another card, another exception, an exception left out, "any" card.
 */
export const EFFECT_BECOMES_COPY_OF_GRAVEYARD_CARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    "~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this ability",
    '~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it’s legendary in addition to its other types, and it has this ability',
  ],
  rejects: [
    "~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this ability.",
    "~ becomes a copy of target creature card in your graveyard with mana value X until end of turn, except its name is ~, it's legendary in addition to its other types, and it has this ability",
    "~ becomes a copy of target creature card in a graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this ability",
    "~ becomes a copy of target creature card in your graveyard, except its name is ~, it's legendary in addition to its other types, and it has this ability",
    '~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, and it has this ability',
    "~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~ and it's legendary in addition to its other types",
    "~ becomes a copy of target creature card in your graveyard with mana value X, except it's legendary in addition to its other types, and it has this ability",
    "~ becomes a copy of target creature in your graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this ability",
    "target creature becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this ability",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
      spanned(
        pattern(
          /, except its name is ~, it['’]s legendary in addition to its other types, and it has this ability(?![\p{L}\p{N}])/iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [objects, , of, except] = r.value;
    const filter = of.filter;
    // One creature card of your graveyard whose mana value is the X of the ability.
    if (
      of.det !== 'target' ||
      of.plural ||
      of.upTo ||
      of.other ||
      filter.zone !== 'graveyard' ||
      filter.controller !== 'you' ||
      filter.manaValueX !== true ||
      filter.types?.length !== 1 ||
      filter.types[0] !== 'creature'
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    const clause: IrClause = makeClause(
      ID,
      'becomeCopyFromGraveyard',
      {
        objects,
        of,
        keepName: flag(ID, true, except.span),
        addLegendary: flag(ID, true, except.span),
        withThisAbility: flag(ID, true, except.span),
      },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

const KEYWORD_ID = 'effect.becomes-copy-of-graveyard-card-with-keyword';
const BOUNDARY = '(?![\\p{L}\\p{N}])';

const KEYWORD = pattern(
  new RegExp(
    `(${SIMPLE_KEYWORDS.map(([word]) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .sort((a, b) => b.length - a.length)
      .join('|')})${BOUNDARY}`,
    'iu',
  ),
);

/**
 * `effect.becomes-copy-of-graveyard-card-with-keyword`: "~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability." (Likeness
 * Looter, CR 707.2, 707.9b, 613.2a: a layer 1 effect with no end that gives this permanent the copiable values of the card as they are when the ability resolves, except that it also has a
 * keyword and the ability that is resolving, so it can do the same again; it keeps no name of its own). The engine's `becomeCopy` with `abilities` and `withThisAbility`. Only `~` itself, only a
 * creature card of your graveyard whose mana value is the X of the ability, only one keyword. Not read: a duration, another subject, another card, another exception, no "this ability".
 */
export const EFFECT_BECOMES_COPY_OF_GRAVEYARD_CARD_WITH_KEYWORD = defineRule<Clauses>({
  id: KEYWORD_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability',
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has haste and this ability',
  ],
  rejects: [
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying',
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has this ability',
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has banana and this ability',
    '~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability and haste',
    '~ becomes a copy of target creature card in your graveyard with mana value X until end of turn, except it has flying and this ability',
    '~ becomes a copy of target creature card in a graveyard with mana value X, except it has flying and this ability',
    '~ becomes a copy of target creature card in your graveyard, except it has flying and this ability',
    '~ becomes a copy of target creature in your graveyard with mana value X, except it has flying and this ability',
    'target creature becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
      spanned(literal(', except it has ')),
      spanned(KEYWORD),
      spanned(pattern(new RegExp(` and this ability${BOUNDARY}`, 'iu'))),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [objects, , of, , keyword, ability] = r.value;
    const filter = of.filter;
    if (
      of.det !== 'target' ||
      of.plural ||
      of.upTo ||
      of.other ||
      filter.zone !== 'graveyard' ||
      filter.controller !== 'you' ||
      filter.manaValueX !== true ||
      filter.types?.length !== 1 ||
      filter.types[0] !== 'creature'
    ) {
      return fail(ctx, pos);
    }
    const word: IrArg = {
      kind: 'keywordName',
      name: (keyword.value[1] ?? '').toLowerCase(),
      span: keyword.span,
      rule: KEYWORD_ID,
    };
    const clause: IrClause = makeClause(
      KEYWORD_ID,
      'becomeCopyFromGraveyardWithKeyword',
      { objects, of, keyword: word, withThisAbility: flag(KEYWORD_ID, true, ability.span) },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

const PERMANENT_ID = 'effect.becomes-copy-of-graveyard-permanent-card-until-end-of-turn';

/**
 * `effect.becomes-copy-of-graveyard-permanent-card-until-end-of-turn`: "~ becomes a copy of target permanent card in your graveyard until end of turn" (Shifting Woodland; CR 707.2,
 * 707.3, 611.2a, 613.2a, 514.2: the permanent gets the copiable values of the card as they are when the ability resolves, a layer 1 effect that ends in the cleanup step; counters, damage
 * and other effects stay). The engine's `becomeCopy` of `~`, of the target card, until end of turn. Only `~` itself, only a permanent card of your graveyard, only this duration. Not read: no
 * duration, another duration, another card kind, a graveyard that is not yours, another subject, an exception, a mana value.
 */
export const EFFECT_BECOMES_COPY_OF_GRAVEYARD_PERMANENT_CARD = defineRule<Clauses>({
  id: PERMANENT_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 707.3 (Copying Objects)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: ['~ becomes a copy of target permanent card in your graveyard until end of turn'],
  rejects: [
    '~ becomes a copy of target permanent card in your graveyard',
    '~ becomes a copy of target permanent card in your graveyard until your next turn',
    '~ becomes a copy of target creature card in your graveyard until end of turn',
    '~ becomes a copy of target permanent card in a graveyard until end of turn',
    "~ becomes a copy of target permanent card in an opponent's graveyard until end of turn",
    '~ becomes a copy of target permanent card in your graveyard with mana value X until end of turn',
    '~ becomes a copy of target permanent card in your graveyard until end of turn, except it has haste',
    '~ becomes a copy of target permanent card in your graveyard until end of turn.',
    'target land becomes a copy of target permanent card in your graveyard until end of turn',
    '~ becomes a copy of target permanent in your graveyard until end of turn',
  ],
  parse: single(
    PERMANENT_ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a copy of '),
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-cards-in-your-graveyard'] }),
        (n) =>
          n.det === 'target' &&
          !n.plural &&
          !n.upTo &&
          !n.other &&
          n.count === undefined &&
          n.filter.zone === 'graveyard' &&
          n.filter.controller === 'you' &&
          n.filter.manaValueX !== true &&
          n.filter.manaValueAtMostAmount === undefined &&
          // "permanent card": a card of any permanent type, the six types as a choice, and nothing else said of it.
          n.filter.anyOf?.length === 6 &&
          (n.filter.types ?? []).length === 0 &&
          (n.filter.subtypes ?? []).length === 0 &&
          (n.filter.supertypes ?? []).length === 0 &&
          (n.filter.notTypes ?? []).length === 0,
      ),
      literal(' '),
      family<IrDuration>('duration'),
      pattern(/(?=\.|$)/u),
    ),
    ([objects, , of, , duration]): {
      verb: string;
      args: Record<string, IrNoun>;
      duration: IrDuration;
    } => ({ verb: 'becomeCopyFromGraveyardPermanent', args: { objects, of }, duration }),
  ),
});

export const BECOMES_COPY_GRAVEYARD_EFFECT_RULES = [
  EFFECT_BECOMES_COPY_OF_GRAVEYARD_CARD,
  EFFECT_BECOMES_COPY_OF_GRAVEYARD_CARD_WITH_KEYWORD,
  EFFECT_BECOMES_COPY_OF_GRAVEYARD_PERMANENT_CARD,
];
