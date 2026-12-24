/**
 * Static statements of Kopala, Warden of Waves (Explorers of the Deep deck, issue 136): "Spells your opponents cast that target a Merfolk you control cost {2} more to cast." (CR 601.2f,
 * 601.2c, 113.6, 604.2) and "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." (CR 601.2f, 602.2b): a tax on what an opponent aims at a
 * kind of permanent its controller has, the engine's `costIncrease` of the spells and `abilityCostIncrease` of the activated abilities.
 */
import { choice, fail, literal, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule } from '../registry';

/**
 * "a Merfolk you control", "a creature you control", "a creature or planeswalker you control" (Kasmina, Enigmatic Mentor): one creature type, "creature" or "creature or planeswalker",
 * with the controller. The permanent is named by what it is, as a target is.
 */
const KIND_YOU_CONTROL: Parser<IrFilter> = (ctx, pos) => {
  const lead = pattern(/an? /iu)(ctx, pos);
  if (!lead.ok) return lead;
  const either = pattern(/creature or planeswalker you control(?![\p{L}\p{N}'’])/iu)(ctx, lead.pos);
  if (either.ok) {
    const raw = 'creature or planeswalker';
    return {
      ok: true,
      value: {
        anyOf: ['creature', 'planeswalker'].map((t): IrFilter => ({ types: [t], raw: t })),
        controller: 'you',
        raw,
      },
      pos: either.pos,
    };
  }
  const kind = choice(
    map(literal('creature'), () => undefined),
    map(SUBTYPE_WORD_NUMBERED, (w) => w.subtype),
  )(ctx, lead.pos);
  if (!kind.ok) return kind;
  if (kind.value !== undefined && !CREATURE_TYPES.has(kind.value)) return fail(ctx, pos);
  const tail = pattern(/ you control(?![\p{L}\p{N}'’])/iu)(ctx, kind.pos);
  if (!tail.ok) return tail;
  const raw = ctx.text.slice(lead.pos, kind.pos);
  const filter: IrFilter =
    kind.value === undefined
      ? { types: ['creature'], controller: 'you', raw }
      : { subtypes: [kind.value], controller: 'you', raw };
  return { ok: true, value: filter, pos: tail.pos };
};

const COST = pattern(/ cost \{([1-9]\d*)\} more to /iu);

function statement(
  rule: string,
  pos: number,
  end: number,
  subject: IrNoun,
  effect: IrStaticEffect,
): { readonly ok: true; readonly value: IrStatic; readonly pos: number } {
  return {
    ok: true,
    value: {
      kind: 'static',
      subject,
      effects: [effect],
      span: { start: pos, end },
      rule,
    },
    pos: end,
  };
}

const SPELLS_ID = 'static.spells-cost-increase-targeting-kind';

/**
 * `static.spells-cost-increase-targeting-kind`: "Spells your opponents cast that target a Merfolk you control cost {2} more to cast." (or "... you or a permanent you control") A static ability of a permanent: each spell an
 * opponent of its controller casts that targets a permanent of that kind its controller has costs generic mana more (the engine's `costIncrease` with `targetsObject`, CR 601.2c: the
 * targets are chosen before the cost is determined). Not read: "you cast" or no caster, "that target ~" (`static.spells-cost-increase-targeting-self`), a target the caster controls or of
 * no controller, a word that is no creature type, a cost that is not generic mana, "less", "to activate" and a missing period.
 */
export const STATIC_SPELLS_COST_INCREASE_TARGETING_KIND = defineRule<IrStatic>({
  id: SPELLS_ID,
  family: 'static',
  leading: ['spells'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 601.2c (Casting Spells)',
    'CR 113.6 (Abilities That Function in Zones Other Than the Battlefield)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Spells your opponents cast that target a Merfolk you control cost {2} more to cast.',
    'Spells your opponents cast that target an Elf you control cost {1} more to cast.',
    'Spells your opponents cast that target a creature you control cost {3} more to cast.',
    'Spells your opponents cast that target a creature or planeswalker you control cost {2} more to cast.',
    'Spells your opponents cast that target you or a permanent you control cost {2} more to cast.',
  ],
  rejects: [
    'Spells your opponents cast that target a Merfolk you control cost {2} more to cast',
    'Spells your opponents cast that target you cost {2} more to cast.',
    'Spells your opponents cast that target you or a creature you control cost {2} more to cast.',
    'Spells you cast that target a Merfolk you control cost {2} more to cast.',
    'Spells your opponents cast that target a Merfolk cost {2} more to cast.',
    'Spells your opponents cast that target a Merfolk you control cost {2} less to cast.',
    'Spells your opponents cast that target a Merfolk you control cost {X} more to cast.',
    'Spells your opponents cast that target a Merfolk you control cost {W} more to cast.',
    'Spells your opponents cast that target a Merfolk you control cost {2} more to activate.',
    'Spells your opponents cast that target a Banana you control cost {2} more to cast.',
    "Spells your opponents cast that target a Merfolk you don't control cost {2} more to cast.",
    'Spells your opponents cast that target ~ cost {2} more to cast.',
    'Spells your opponents cast that target a creature or planeswalker cost {2} more to cast.',
    'Spells your opponents cast that target a creature or artifact you control cost {2} more to cast.',
    'Abilities your opponents activate that target a Merfolk you control cost {2} more to cast.',
  ],
  parse: (ctx, pos) => {
    const head = literal('Spells your opponents cast that target ')(ctx, pos);
    if (!head.ok) return head;
    // Monastery Siege (CR 601.2f): "you or a permanent you control", the player or a permanent of theirs.
    const yours = literal('you or a permanent you control')(ctx, head.pos);
    const kind = yours.ok ? { ...yours, value: undefined } : KIND_YOU_CONTROL(ctx, head.pos);
    if (!kind.ok) return kind;
    const r = sequence(COST, literal('cast.'))(ctx, kind.pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter:
        kind.value === undefined
          ? { controller: 'opponent', castTargetsYouOrYours: true, raw: 'Spells' }
          : { controller: 'opponent', castTargets: kind.value, raw: 'Spells' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + 'Spells'.length },
      rule: SPELLS_ID,
    };
    return statement(SPELLS_ID, pos, r.pos, subject, {
      kind: 'costIncrease',
      amount: Number(r.value[0][1]),
    });
  },
});

const ABILITIES_ID = 'static.abilities-cost-increase-targeting-kind';

/**
 * `static.abilities-cost-increase-targeting-kind`: "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." A static ability of a permanent: each
 * activated ability a player who is an opponent of its controller activates that targets a permanent of that kind its controller has costs generic mana more (the engine's
 * `abilityCostIncrease`, CR 602.2b: the targets are chosen before the cost is determined). Not read: "you activate" or no activator, a target the activator controls or of no controller, a
 * word that is no creature type, a cost that is not generic mana, "less", "to cast" and a missing period.
 */
export const STATIC_ABILITIES_COST_INCREASE_TARGETING_KIND = defineRule<IrStatic>({
  id: ABILITIES_ID,
  family: 'static',
  leading: ['abilities'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Abilities your opponents activate that target a Merfolk you control cost {2} more to activate.',
    'Abilities your opponents activate that target an Elf you control cost {1} more to activate.',
    'Abilities your opponents activate that target a creature you control cost {3} more to activate.',
    'Abilities your opponents activate that target a creature or planeswalker you control cost {2} more to activate.',
  ],
  rejects: [
    'Abilities your opponents activate that target a Merfolk you control cost {2} more to activate',
    'Abilities you activate that target a Merfolk you control cost {2} more to activate.',
    'Abilities your opponents activate that target a Merfolk cost {2} more to activate.',
    'Abilities your opponents activate that target a Merfolk you control cost {2} less to activate.',
    'Abilities your opponents activate that target a Merfolk you control cost {X} more to activate.',
    'Abilities your opponents activate that target a Merfolk you control cost {W} more to activate.',
    'Abilities your opponents activate that target a Merfolk you control cost {2} more to cast.',
    'Abilities your opponents activate that target a Banana you control cost {2} more to activate.',
    "Abilities your opponents activate that target a Merfolk you don't control cost {2} more to activate.",
    'Abilities your opponents activate that target ~ cost {2} more to activate.',
  ],
  parse: (ctx, pos) => {
    const head = literal('Abilities your opponents activate that target ')(ctx, pos);
    if (!head.ok) return head;
    const kind = KIND_YOU_CONTROL(ctx, head.pos);
    if (!kind.ok) return kind;
    const r = sequence(COST, literal('activate.'))(ctx, kind.pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'opponent', raw: 'Abilities' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + 'Abilities'.length },
      rule: ABILITIES_ID,
    };
    return statement(ABILITIES_ID, pos, r.pos, subject, {
      kind: 'abilityCostIncrease',
      amount: Number(r.value[0][1]),
      targeting: kind.value,
    });
  },
});

const TAX_ID = 'static.opponents-tax-during-your-turn';

/**
 * `static.opponents-tax-during-your-turn`: "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless
 * they're mana abilities." A static ability of a permanent: while it is its controller's turn, each spell an opponent casts costs generic mana more (`costIncrease`) and each activated
 * ability an opponent activates that is not a mana ability does too (`abilityCostIncrease` with no target named), CR 601.2f, 602.2b, 605.1a. Both amounts are the same number. Not read:
 * another turn, "you cast", amounts that differ, "less", a cost that is not generic mana, no exception for the mana abilities and a missing period.
 */
export const STATIC_OPPONENTS_TAX_DURING_YOUR_TURN = defineRule<IrStatic>({
  id: TAX_ID,
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 605.1a (Activated Mana Abilities)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities.",
    "During your turn, spells your opponents cast cost {2} more to cast and abilities your opponents activate cost {2} more to activate unless they're mana abilities.",
  ],
  rejects: [
    "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities",
    "During an opponent's turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities.",
    "During your turn, spells you cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities.",
    "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {2} more to activate unless they're mana abilities.",
    "During your turn, spells your opponents cast cost {1} less to cast and abilities your opponents activate cost {1} less to activate unless they're mana abilities.",
    "During your turn, spells your opponents cast cost {W} more to cast and abilities your opponents activate cost {W} more to activate unless they're mana abilities.",
    'During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate.',
  ],
  parse: (ctx, pos) => {
    const head = literal('During your turn, spells your opponents cast')(ctx, pos);
    if (!head.ok) return head;
    const first = COST(ctx, head.pos);
    if (!first.ok) return first;
    const mid = literal('cast and abilities your opponents activate')(ctx, first.pos);
    if (!mid.ok) return mid;
    const second = COST(ctx, mid.pos);
    if (!second.ok) return second;
    if (second.value[1] !== first.value[1]) return fail(ctx, pos);
    const tail = literal("activate unless they're mana abilities.")(ctx, second.pos);
    if (!tail.ok) return tail;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'opponent', raw: 'spells' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: tail.pos },
      rule: TAX_ID,
    };
    return statement(TAX_ID, pos, tail.pos, subject, {
      kind: 'duringYourTurnTax',
      amount: Number(first.value[1]),
    });
  },
});

export const KOPALA_STATIC_RULES = [
  STATIC_SPELLS_COST_INCREASE_TARGETING_KIND,
  STATIC_ABILITIES_COST_INCREASE_TARGETING_KIND,
  STATIC_OPPONENTS_TAX_DURING_YOUR_TURN,
];
