/**
 * Static statements of the Jubilant Skybonder group (First Flight deck, D-149): "Spells your opponents cast that target ~ cost {2} more to cast." (CR 601.2f, 601.2c, 113.6, 604.2) and
 * the quoted static ability a group has ("Creatures you control with flying have \"...\"", CR 613.1f, 604.1).
 */
import { fail, literal, type Parser, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { defineRule } from '../registry';
import { spellSubject } from './cost';
import { readQuotedAbility } from './quoted';

const ID = 'static.spells-cost-increase-targeting-self';

/**
 * `static.spells-cost-increase-targeting-self`: "Spells your opponents cast that target ~ cost {2} more to cast." A static ability of a permanent: each spell an opponent of its controller
 * casts that targets it costs generic mana more, or life ("cost an additional 3 life to cast", Terror of the Peaks) (the engine's `costIncrease`, with `~` the permanent that has the ability,
 * also when the ability is a quoted one a group has). Not read:
 * "you cast" or no caster, another kind of spell, "that target a creature", a cost that is not generic mana ({X}, colored), "less", "to activate" and a missing period.
 */
export const STATIC_SPELLS_COST_INCREASE_TARGETING_SELF = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: [],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 601.2c (Casting Spells)',
    'CR 113.6 (Abilities That Function in Zones Other Than the Battlefield)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Spells your opponents cast that target ~ cost {2} more to cast.',
    'Spells your opponents cast that target ~ cost {1} more to cast.',
    'Spells your opponents cast that target ~ cost {3} more to cast.',
    // Terror of the Peaks: life, not mana.
    'Spells your opponents cast that target ~ cost an additional 3 life to cast.',
  ],
  rejects: [
    'Spells your opponents cast that target ~ cost {2} more to cast',
    'Spells you cast that target ~ cost {2} more to cast.',
    'Spells that target ~ cost {2} more to cast.',
    'Spells your opponents cast that target ~ cost {2} less to cast.',
    'Spells your opponents cast that target ~ cost {X} more to cast.',
    'Spells your opponents cast that target ~ cost {W} more to cast.',
    'Spells your opponents cast that target ~ cost {0} more to cast.',
    'Spells your opponents cast that target ~ cost {2}{W} more to cast.',
    'Spells your opponents cast that target ~ cost {2} more to activate.',
    'Spells your opponents cast that target a creature cost {2} more to cast.',
    'Spells your opponents cast that target ~ cost more to cast.',
    'Spells your opponents cast cost {2} more to cast.',
    'Creature spells your opponents cast that target ~ cost {2} more to cast.',
    'Abilities your opponents activate that target ~ cost {2} more to activate.',
    'Spells your opponents cast that target ~ cost an additional 0 life to cast.',
    'Spells your opponents cast that target ~ cost an additional X life to cast.',
    'Spells your opponents cast that target ~ cost an additional 3 life to cast',
    'Spells your opponents cast that target ~ cost an additional 3 life and {1} to cast.',
  ],
  parse: (ctx, pos) => {
    const head = literal('Spells your opponents cast that target ~ cost ')(ctx, pos);
    if (!head.ok) return head;
    // Terror of the Peaks (CR 119.4): "cost an additional 3 life to cast": life paid with the other costs.
    const life = pattern(/an additional ([1-9]\d*) life to cast\./u)(ctx, head.pos);
    const r = life.ok ? life : pattern(/\{([1-9]\d*)\} more to cast\./u)(ctx, head.pos);
    if (!r.ok) return r;
    const subjectEnd = pos + 'Spells'.length;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { controller: 'opponent', castTargetsSelf: true, raw: 'Spells' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: subjectEnd },
      rule: ID,
    };
    const effect: IrStaticEffect = {
      kind: 'costIncrease',
      amount: Number(r.value[1]),
      ...(life.ok ? { life: true as const } : {}),
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [effect],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

/**
 * A quoted static ability a group has (CR 604.1, 613.1f): `have "Spells your opponents cast that target ~ cost {2} more to cast."`. Only the cost increase is read from a quotation: any other
 * quoted static ability stays text that is not read (`grantQuoted`). The quoted line is read by the phrase rule above; `~` in it is the permanent that has the ability.
 */
export const QUOTED_COST_INCREASE: Parser<readonly IrStaticEffect[]> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false, statics: true });
  if (!read.ok) return read;
  const { ability } = read.value;
  if (
    ability.kind !== 'static' ||
    ability.statement.effects.length !== 1 ||
    ability.statement.effects[0]?.kind !== 'costIncrease'
  ) {
    return fail(ctx, pos);
  }
  return { ok: true, value: [{ kind: 'grantAbility', ability: read.value }], pos: read.pos };
};

const TAX_ID = 'static.opponents-spells-cost-increase';

/**
 * `static.opponents-spells-cost-increase`: "Artifact and enchantment spells your opponents cast cost {2} more to cast." (Aura of Silence; CR 601.2f, 604.2, 102.3). A static ability
 * of a permanent: each spell the description names that an opponent of its controller casts costs generic mana more (the engine's `costIncrease`). Not read: "you cast" or no caster,
 * "that target ...", a cost that is not generic mana, "less", "to activate", a condition and a missing period.
 */
export const STATIC_OPPONENTS_SPELLS_COST_INCREASE = defineRule<IrStatic>({
  id: TAX_ID,
  family: 'static',
  leading: [],
  cites: ['CR 601.2f (Casting Spells)', 'CR 604.2 (Handling Static Abilities)'],
  examples: [
    'Artifact and enchantment spells your opponents cast cost {2} more to cast.',
    'Creature spells your opponents cast cost {1} more to cast.',
    'Noncreature spells your opponents cast cost {1} more to cast.',
    'Spells your opponents cast cost {1} more to cast.',
  ],
  rejects: [
    'Spells your opponents cast cost {1} more to cast',
    'Artifact and enchantment spells your opponents cast cost {2} more to cast',
    'Artifact and enchantment spells you cast cost {2} more to cast.',
    'Artifact and enchantment spells cost {2} more to cast.',
    'Artifact and enchantment spells your opponents cast cost {2} less to cast.',
    'Artifact and enchantment spells your opponents cast cost {W} more to cast.',
    'Artifact and enchantment spells your opponents cast cost {X} more to cast.',
    'Artifact and enchantment spells your opponents cast cost {2} more to activate.',
    'Spells your opponents cast that target ~ cost {2} more to cast.',
  ],
  parse: (ctx, pos) => {
    // Quiet: what other statements about spells stop at stays theirs.
    const r = quiet(
      sequence(spellSubject(), pattern(/ your opponents cast cost \{([1-9]\d*)\} more to cast\./u)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [filter, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: 'opponent' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + filter.raw.length },
      rule: TAX_ID,
    };
    const effect: IrStaticEffect = { kind: 'costIncrease', amount: Number(tail[1]) };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [effect],
        span: { start: pos, end: r.pos },
        rule: TAX_ID,
      },
      pos: r.pos,
    };
  },
});

const ALL_TAX_ID = 'static.spells-cost-increase';

/**
 * `static.spells-cost-increase`: "Noncreature spells cost {1} more to cast." (Thalia, Guardian of Thraben, Thorn of Amethyst, Sphere of Resistance; CR 601.2f, 604.2). A static ability of a
 * permanent: each spell the description names costs generic mana more, whoever casts it (the engine's `costIncrease` with no caster in the filter), "Spells" alone being every spell. Not read:
 * "you cast" or "your opponents cast" (the rules for those), a cost that is not generic mana, "less", "to activate", "of the chosen type" (the choice is another sentence), a condition and a
 * missing period.
 */
export const STATIC_SPELLS_COST_INCREASE = defineRule<IrStatic>({
  id: ALL_TAX_ID,
  family: 'static',
  leading: [],
  cites: ['CR 601.2f (Casting Spells)', 'CR 604.2 (Handling Static Abilities)'],
  examples: [
    'Noncreature spells cost {1} more to cast.',
    'Nonartifact spells cost {1} more to cast.',
    'Spells cost {1} more to cast.',
    'Creature spells cost {2} more to cast.',
    'Red spells cost {2} more to cast.',
    'Artifact and enchantment spells cost {2} more to cast.',
  ],
  rejects: [
    'Noncreature spells cost {1} more to cast',
    'Noncreature spells you cast cost {1} more to cast.',
    'Noncreature spells your opponents cast cost {1} more to cast.',
    'Noncreature spells cost {1} less to cast.',
    'Noncreature spells cost {W} more to cast.',
    'Noncreature spells cost {X} more to cast.',
    'Noncreature spells cost {1} more to activate.',
    'Noncreature spells cost {1} more to cast as long as you control an artifact.',
    'Spells of the chosen type cost {1} more to cast.',
    'Spells that target ~ cost {1} more to cast.',
  ],
  parse: (ctx, pos) => {
    // Quiet: what other statements about spells stop at stays theirs.
    const r = quiet(sequence(spellSubject(), pattern(/ cost \{([1-9]\d*)\} more to cast\./u)))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const [filter, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + filter.raw.length },
      rule: ALL_TAX_ID,
    };
    const effect: IrStaticEffect = { kind: 'costIncrease', amount: Number(tail[1]) };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [effect],
        span: { start: pos, end: r.pos },
        rule: ALL_TAX_ID,
      },
      pos: r.pos,
    };
  },
});

const ZONE_TAX_ID = 'static.opponents-spells-from-graveyard-or-exile-cost-increase';

/**
 * `static.opponents-spells-from-graveyard-or-exile-cost-increase`: "Spells your opponents cast from graveyards or from exile cost {2} more to cast." (Aven Interrupter; CR 601.2a, 601.2f,
 * 604.2). The engine's `costIncrease` of the spells an opponent casts from a graveyard or from exile. Not read: one zone alone, "you cast", "that target ...", "less", a kind of spell.
 */
export const STATIC_OPPONENTS_SPELLS_FROM_GRAVEYARD_OR_EXILE_COST_INCREASE = defineRule<IrStatic>({
  id: ZONE_TAX_ID,
  family: 'static',
  leading: [],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'Spells your opponents cast from graveyards or from exile cost {2} more to cast.',
    'Spells your opponents cast from graveyards or from exile cost {1} more to cast.',
  ],
  rejects: [
    'Spells your opponents cast from graveyards or from exile cost {2} more to cast',
    'Spells you cast from graveyards or from exile cost {2} more to cast.',
    'Spells your opponents cast from exile cost {2} more to cast.',
    'Creature spells your opponents cast from graveyards or from exile cost {2} more to cast.',
    'Spells your opponents cast from graveyards or from exile cost {2} less to cast.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /Spells your opponents cast from graveyards or from exile cost \{([1-9]\d*)\} more to cast\./u,
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'Spells', controller: 'opponent' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + 'Spells'.length },
      rule: ZONE_TAX_ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'costIncrease', amount: Number(r.value[1]), fromGraveyardOrExile: true }],
        span: { start: pos, end: r.pos },
        rule: ZONE_TAX_ID,
      },
      pos: r.pos,
    };
  },
});

const EXCEPT_TURN_ID = 'static.spells-cost-increase-except-casters-turn';

/**
 * `static.spells-cost-increase-except-casters-turn`: "Each spell costs {3} more to cast except during its controller's turn." (Defense Grid; CR 601.2f, 604.2): every spell costs
 * more unless the player casting it is the active player. Not read: a kind of spell, a cost that is not generic mana, "your turn" (the turn of the permanent's controller) and a
 * missing period.
 */
export const STATIC_SPELLS_COST_INCREASE_EXCEPT_CASTERS_TURN = defineRule<IrStatic>({
  id: EXCEPT_TURN_ID,
  family: 'static',
  leading: ['each'],
  cites: ['CR 601.2f (Casting Spells)', 'CR 604.2 (Handling Static Abilities)'],
  examples: [
    "Each spell costs {3} more to cast except during its controller's turn.",
    'Each spell costs {1} more to cast except during its controller’s turn.',
  ],
  rejects: [
    "Each spell costs {3} more to cast except during its controller's turn",
    'Each spell costs {3} more to cast except during your turn.',
    "Each creature spell costs {3} more to cast except during its controller's turn.",
    "Each spell costs {3} less to cast except during its controller's turn.",
    "Each spell costs {W} more to cast except during its controller's turn.",
    'Each spell costs {3} more to cast.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each spell costs \{([1-9]\d*)\} more to cast except during its controller['’]s turn\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const amount = Number(r.value[1]);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'spell' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: EXCEPT_TURN_ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'costIncrease', amount, exceptOnCastersTurn: true }],
        span: { start: pos, end: r.pos },
        rule: EXCEPT_TURN_ID,
      },
      pos: r.pos,
    };
  },
});

export const SKYBONDER_STATIC_RULES = [
  STATIC_SPELLS_COST_INCREASE_EXCEPT_CASTERS_TURN,
  STATIC_SPELLS_COST_INCREASE_TARGETING_SELF,
  STATIC_OPPONENTS_SPELLS_FROM_GRAVEYARD_OR_EXILE_COST_INCREASE,
  STATIC_OPPONENTS_SPELLS_COST_INCREASE,
  STATIC_SPELLS_COST_INCREASE,
];
