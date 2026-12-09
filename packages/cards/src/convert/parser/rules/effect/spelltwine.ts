/**
 * Effect rule of Spelltwine (issue 874): the exile of one card from your graveyard and one from an opponent's, the copies of both, and the copies cast if able without paying their mana costs.
 *
 * - `effect.exile-two-copy-cast-if-able`: "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. Copy those cards. Cast the
 *   copies if able without paying their mana costs." (CR 707.12, 608.2g, 118.9, 101.4): the three sentences of one instruction, joined by `segment.ts`. The engine's `exile` of the two targets
 *   and a `copyCardAndCast` that is `mandatory`.
 */
import { fail, pattern } from '../../combinators';
import type { IrClause } from '../../ir/types';
import { defineRule, family } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';
const COPY_TAIL = new RegExp(
  `\\. copy those cards\\. cast the copies if able without paying their mana costs${BOUNDARY}`,
  'iu',
);
const COPY_TAIL_TEST =
  /\. copy those cards\. cast the copies if able without paying their mana costs/iu;
/** The exile names two targets, the second in an opponent's graveyard: "... from your graveyard and target ... card from an opponent's graveyard". */
const TWO_TARGETS =
  /^exile target [^.]* from your graveyard and target [^.]* from an opponent['’]s graveyard$/iu;

/**
 * `effect.exile-two-copy-cast-if-able`: the two cards exiled are copied and each copy must be cast if it can be, without paying its mana cost (CR 707.12: an effect can have a player cast a copy of
 * a card; CR 608.2g: during resolution, with no priority, "if able" leaves no choice to cast none; CR 118.9). Any exile of the two targets that the exile rule reads comes first. Not read: a copy that
 * is not cast, "you may cast", a cast that is not "if able", "them" cast instead of the copies, a cost.
 */
export const EFFECT_EXILE_TWO_COPY_CAST_IF_ABLE = defineRule<Clauses>({
  id: 'effect.exile-two-copy-cast-if-able',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 707.12 (Copying Objects)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 707.2 (Copying Objects)',
  ],
  examples: [
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast the copies if able without paying their mana costs",
    "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. Copy those cards. Cast the copies if able without paying their mana costs",
  ],
  rejects: [
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards",
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. you may cast the copies without paying their mana costs",
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast the copies without paying their mana costs",
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast the copies if able by paying their mana costs",
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast them if able without paying their mana costs",
    "exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast the copies if able without paying their mana costs and draw a card",
    'exile target instant or sorcery card from your graveyard. copy those cards. cast the copies if able without paying their mana costs',
    "exile target instant or sorcery card from a graveyard and target instant or sorcery card from an opponent's graveyard. copy those cards. cast the copies if able without paying their mana costs",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-two-copy-cast-if-able';
    if (!COPY_TAIL_TEST.test(ctx.text.slice(pos))) return fail(ctx, pos);
    const exiled = family<Clauses>('effect', { only: ['effect.exile'] })(ctx, pos);
    if (!exiled.ok) return exiled;
    const [only, ...more] = exiled.value;
    if (only === undefined || more.length > 0) return fail(ctx, pos);
    if (!TWO_TARGETS.test(ctx.text.slice(pos, exiled.pos))) return fail(ctx, pos);
    const tail = pattern(COPY_TAIL)(ctx, exiled.pos);
    if (!tail.ok) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    const copy: IrClause = makeClause(
      id,
      'copyCardAndCast',
      { mandatory: flag(id, true, span) },
      span,
    );
    return {
      ok: true,
      value: [
        {
          ...only,
          args: { ...only.args, keepMoved: flag(id, true, span) },
          span,
          rule: id,
          connector: 'and' as const,
        },
        { ...copy, optional: false },
      ],
      pos: tail.pos,
    };
  },
});

export const SPELLTWINE_EFFECT_RULES = [EFFECT_EXILE_TWO_COPY_CAST_IF_ABLE];
