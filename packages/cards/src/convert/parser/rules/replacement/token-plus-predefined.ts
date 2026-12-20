/**
 * "If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead." (Donatello, the Brains) and "... those tokens plus an additional Food
 * token are created instead." (Peregrin Took; CR 614.1a, 111.2, 111.10, 614.5, 616.1): the engine's `tokensInstead` in `plusOne` mode, for a predefined token.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrAmount, IrClause, IrNoun, IrToken } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { everyToken } from './hashaton-group-3';
import { replacement } from './shared';

/** "a" or "an additional" (Peregrin Took): one token. */
const A = map(
  spanned(pattern(/an additional(?![\p{L}\p{N}])|a(?![\p{L}\p{N}])/iu)),
  ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
);

/**
 * `replacement.tokens-plus-predefined`: "If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead." (CR 614.1a,
 * 111.2, 614.5: the tokens stay and one predefined token is made too, whatever the creation made; a creation is replaced once by one effect). "an additional" says the same (Peregrin Took:
 * what the creating effect said about the tokens, such as tapped, applies to the Food too, and the abilities it gave them do not: the card's rulings, as `plusOne` has it). The token is
 * the Mutagen or one of the predefined tokens the engine has a preset for (CR 111.10). Not read: a kind of token ("creature tokens"), another player, another count, a token that is not
 * predefined (Quina, Qu Gourmet's Frog), a missing period or "instead".
 */
export const REPLACEMENT_TOKENS_PLUS_PREDEFINED = defineRule<IrAbility>({
  id: 'replacement.tokens-plus-predefined',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 111.2 (Tokens)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Clue token are created instead.',
  ],
  rejects: [
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead',
    'If one or more tokens would be created under your control, those tokens plus an additional Goblin token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus an Food token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a 1/1 green Frog creature token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created.',
    'If one or more tokens would be created under your control, those tokens plus two Mutagen tokens are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Wicked token are created instead.',
    'If one or more creature tokens would be created under your control, those tokens plus a Mutagen token are created instead.',
    'If one or more tokens would be created under an opponent’s control, those tokens plus a Mutagen token are created instead.',
    'If one or more tokens would be created under your control, those tokens plus a Mutagen token are created instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.tokens-plus-predefined';
    const r = sequence(
      literal('if one or more tokens would be created under your control, those tokens plus '),
      A,
      pattern(/ (\p{Lu}\p{L}*) token are created instead\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const name = r.value[2][1] ?? '';
    const predefined = name === 'Mutagen' ? 'Mutagen' : ADDITIONAL_PREDEFINED[name];
    if (predefined === undefined) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const token: IrToken = {
      kind: 'token',
      predefined,
      count: r.value[1],
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'tokensInstead',
      args: {
        what: everyToken(span, id),
        token,
        plusOne: { kind: 'flag', value: true, span, rule: id },
      },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/** The predefined tokens (CR 111.10) of the engine's presets that a "plus an additional" replacement may name. */
const ADDITIONAL_PREDEFINED: Readonly<Record<string, NonNullable<IrToken['predefined']>>> = {
  Treasure: 'Treasure',
  Food: 'Food',
  Clue: 'Clue',
  Gold: 'Gold',
  Map: 'Map',
  Junk: 'Junk',
  Blood: 'Blood',
  Powerstone: 'Powerstone',
};

/**
 * `replacement.predefined-tokens-plus-additional`: "If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token." (Jolene,
 * the Plunder Queen; CR 614.1a, 111.10a, 614.5, 616.1: whenever the controller of the permanent would create Treasure tokens, the same tokens are made and one more, once for the
 * creation; a replacement applies once to one event). The engine's `tokensInstead` in `plus` mode, of the tokens with the subtype, for the predefined token of the same name. Not
 * read: a kind of token that is not one of the predefined, two different names, "tokens" in the singular count, another player, "that many", another count, a missing period.
 */
export const REPLACEMENT_PREDEFINED_TOKENS_PLUS_ADDITIONAL = defineRule<IrAbility>({
  id: 'replacement.predefined-tokens-plus-additional',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 111.10a (Predefined Tokens)',
    'CR 614.5 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.',
    'If you would create one or more Food tokens, instead create those tokens plus an additional Food token.',
  ],
  rejects: [
    'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token',
    'If you would create one or more Treasure tokens, create those tokens plus an additional Treasure token.',
    'If you would create one or more Treasure tokens, instead create those tokens plus an additional Food token.',
    'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure tokens.',
    'If you would create one or more Treasure tokens, instead create those tokens plus two additional Treasure tokens.',
    'If you would create one or more Treasure tokens, instead create those tokens plus a Treasure token.',
    'If you would create one or more Goblin tokens, instead create those tokens plus an additional Goblin token.',
    'If an opponent would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.',
    'If you would create one or more tokens, instead create those tokens plus an additional Treasure token.',
    'If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.predefined-tokens-plus-additional';
    const head = pattern(
      /if you would create one or more (\p{Lu}[\p{L}]*) tokens, instead create those tokens plus an additional (\p{Lu}[\p{L}]*) token\./iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const name = head.value[1] ?? '';
    const predefined = ADDITIONAL_PREDEFINED[name];
    if (predefined === undefined || head.value[2] !== name) return fail(ctx, pos);
    const span = { start: pos, end: head.pos };
    const token: IrToken = {
      kind: 'token',
      predefined,
      count: { kind: 'number', value: 1, span },
      span,
      rule: id,
    };
    const what: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { token: true, subtypes: [name], raw: `${name} tokens` },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'tokensInstead',
      args: { what, token, plus: { kind: 'flag', value: true, span, rule: id } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: head.pos };
  },
});

export const TOKEN_PLUS_PREDEFINED_REPLACEMENT_RULES = [
  REPLACEMENT_TOKENS_PLUS_PREDEFINED,
  REPLACEMENT_PREDEFINED_TOKENS_PLUS_ADDITIONAL,
].map(quietly);
