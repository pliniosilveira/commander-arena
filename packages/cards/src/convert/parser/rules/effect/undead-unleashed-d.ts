/**
 * Effect rules of groups 7 and 8 of the Undead Unleashed deck: "Each player mills three cards. Exile up to two creature cards put into graveyards this way." (Stitcher Geralf) and
 * "Each player mills three cards. You may exile a creature card from among the cards milled this way." (Shadow Kin). The mill is `effect.player.mill`; the choice among the cards it put
 * into graveyards, whoever's they are, is the rule here. The lowering is in `lower/undead-unleashed-d.ts`.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  sequence,
} from '../../combinators';
import type { IrFlag, IrNoun } from '../../ir/types';
import { positiveCount } from '../amount';
import { defineRule, quietly } from '../registry';
import { CARDS } from './galadriel-g2';
import { TAKEN_CARD } from './library';
import { type Clauses, single } from './operands';

const RULE = 'effect.exile-from-among-milled';

/** " from among them", " from among those cards", " from among the cards milled this way", " from among the milled cards": the cards the mill before it put into graveyards. */
const FROM_AMONG: Parser<string> = map(
  sequence(
    literal(' from among '),
    choice(
      literal('them'),
      literal('those cards'),
      literal('the cards milled this way'),
      literal('the milled cards'),
    ),
  ),
  ([, which]) => which,
);

/** What ends the phrase: no word goes on, and "and ..." / "then ..." are other clauses (the sentence is not this phrase). */
const END = pattern(/(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/u);

interface Read {
  readonly noun: IrNoun;
  readonly may: boolean;
}

/**
 * `effect.exile-from-among-milled`: "exile up to two creature cards put into graveyards this way", "you may exile a creature card from among the cards milled this way" (CR 608.2c: the
 * cards of the mill before it; CR 608.2d: the player chooses none, one or up to that many as it comes up; CR 701.17a: the cards a mill put into a graveyard, in whichever graveyard they
 * went; CR 701.13: exile). "A" card is exactly one (or none with "you may"); "up to" a number of two or more in the plural is none up to that many. Not read: "up to one",
 * a number without "up to", "any number of", "all"/"each", a card with a mana value limit, another zone ("from your graveyard", "from among the cards exiled this way"), "that card" or
 * "it" for the cards, "you may" with "up to".
 */
export const EFFECT_EXILE_FROM_AMONG_MILLED = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['you', 'exile'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.17a (Mill)',
    'CR 701.13 (Exile)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'exile up to two creature cards put into graveyards this way',
    'exile up to three creature cards from among the cards milled this way',
    'exile up to two artifact creature cards from among them',
    'you may exile a creature card from among the cards milled this way',
    'you may exile a land card from among them',
    'exile a creature card from among those cards',
    'exile an artifact or creature card from among the milled cards',
    'you may exile a creature card put into a graveyard this way',
  ],
  rejects: [
    'exile up to one creature card put into a graveyard this way',
    'exile up to one creature cards put into graveyards this way',
    'exile two creature cards put into graveyards this way',
    'exile any number of creature cards put into graveyards this way',
    'exile all creature cards put into graveyards this way',
    'exile each creature card put into a graveyard this way',
    'you may exile up to two creature cards put into graveyards this way',
    'exile up to two creature cards put into a graveyard this way',
    'exile a creature card put into graveyards this way',
    'exile up to two creature cards from your graveyard',
    'exile a creature card from your graveyard',
    'exile a creature card from among the cards exiled this way',
    'exile a creature card from among it',
    'exile up to two creature cards from among them into your hand',
    'exile that card',
    'exile it',
    'you may exile a creature card from among the cards milled this way and draw a card',
    'you may exile a creature card from among them, then draw a card',
    'exile up to X creature cards put into graveyards this way',
    'exile up to two creatures put into graveyards this way',
  ],
  parse: single(
    RULE,
    (ctx, pos): ReturnType<Parser<Read>> => {
      const may = optional(literal('you may '), null)(ctx, pos);
      if (!may.ok) return may;
      const verb = literal('exile ')(ctx, may.pos);
      if (!verb.ok) return verb;
      const at = verb.pos;
      // "a creature card" (one card), then "from among them" or "put into a graveyard this way".
      const one = TAKEN_CARD(ctx, at);
      if (one.ok) {
        const where = choice(FROM_AMONG, literal(' put into a graveyard this way'))(ctx, one.pos);
        if (!where.ok) return where;
        const end = END(ctx, where.pos);
        if (!end.ok) return end;
        return { ok: true, value: { noun: one.value, may: may.value !== null }, pos: where.pos };
      }
      // "up to two creature cards": none up to that many, never with "you may".
      if (may.value !== null) return fail(ctx, pos);
      const lead = literal('up to ')(ctx, at);
      if (!lead.ok) return lead;
      const body = sequence(positiveCount, literal(' '), CARDS)(ctx, lead.pos);
      if (!body.ok) return body;
      const [count, , cards] = body.value;
      if (count < 2) return fail(ctx, pos);
      const where = choice(FROM_AMONG, literal(' put into graveyards this way'))(ctx, body.pos);
      if (!where.ok) return where;
      const end = END(ctx, where.pos);
      if (!end.ok) return end;
      const span = { start: at, end: body.pos };
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          ...(cards.types.length > 0 ? { types: cards.types } : {}),
          ...(cards.subtypes.length > 0 ? { subtypes: cards.subtypes } : {}),
          card: true,
          raw: ctx.text.slice(lead.pos, body.pos),
        },
        count: { kind: 'number', value: count, span },
        upTo: true,
        plural: true,
        other: false,
        span,
        rule: RULE,
      };
      return { ok: true, value: { noun, may: false }, pos: where.pos };
    },
    ({ noun, may }) => {
      const flag: IrFlag = { kind: 'flag', value: may, span: noun.span, rule: RULE };
      return { verb: 'exileFromAmongMilled', args: { objects: noun, may: flag } };
    },
  ),
});

/** Quiet: a line this rule does not read ("Exile target creature") must stop where it always did. */
export const UNDEAD_UNLEASHED_D_EFFECT_RULES = [quietly(EFFECT_EXILE_FROM_AMONG_MILLED)];
