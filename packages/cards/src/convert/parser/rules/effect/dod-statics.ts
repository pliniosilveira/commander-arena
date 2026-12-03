/**
 * Effect rules of the statics and equipment group of the Dungeons of Death deck (issue 184): "it and Zombies you control gain deathtouch until end of turn" (Wand of Orcus) and
 * "each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest" (Cataclysmic Gearhulk).
 */
import { fail, literal, pattern, refuseAt, sequence } from '../../combinators';
import type { IrArg, IrClause, IrDuration, IrNoun, IrNounList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { flag } from './dragons';
import { gainParser } from './gain';
import { type Clauses, makeClause } from './operands';

/**
 * The subject "it and <a group of permanents>": `it` is the creature the ability is about (the binding pass reads it: the creature an Equipment is attached to in a trigger of
 * "equipped creature", or `~`), and the group is a plural noun of the controller's with a creature type ("Zombies you control").
 */
function itAndGroup(rule: string) {
  return (ctx: Parameters<ReturnType<typeof sequence>>[0], pos: number) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.it'] }),
      literal(' and '),
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    const [it, , group] = r.value;
    // CR 205.3m: a group of the controller's ("you control"), plural, named by a creature type.
    if (
      !group.plural ||
      group.filter.controller !== 'you' ||
      (group.filter.subtypes?.length ?? 0) === 0
    ) {
      return fail(ctx, pos);
    }
    const list: IrNounList = {
      kind: 'nounList',
      items: [it, group],
      span: { start: pos, end: r.pos },
      rule,
    };
    return { ok: true as const, value: list, pos: r.pos };
  };
}

/**
 * `effect.gain-it-and-group`: "it and Zombies you control gain deathtouch until end of turn" (Wand of Orcus; CR 611.2a a continuous effect of a resolving ability, CR 611.2c the
 * group is fixed as the effect resolves, CR 613.1f layer 6). The engine's `grantKeyword` of the creature the ability is about and of an `each` selector of the group. Not read: a
 * group of another controller or with no creature type, "each", another duration.
 */
export const EFFECT_GAIN_IT_AND_GROUP = defineRule<Clauses>({
  id: 'effect.gain-it-and-group',
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 205.3m (Subtypes)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'it and Zombies you control gain deathtouch until end of turn',
    'it and Elves you control gain trample until end of turn',
  ],
  rejects: [
    'it and Zombies you control gains deathtouch until end of turn',
    'it and Zombies you control gain deathtouch',
    'it and Zombies your opponents control gain deathtouch until end of turn',
    'it and creatures you control gain deathtouch until end of turn',
    'it and Zombies you control each gain deathtouch until end of turn',
    'it and Zombies you control gain flash until end of turn',
  ],
  parse: gainParser(
    'effect.gain-it-and-group',
    [],
    true,
    () => true,
    undefined,
    itAndGroup('effect.gain-it-and-group'),
  ),
});

const SPARE_TYPES = ['artifact', 'creature', 'enchantment', 'planeswalker'] as const;

/**
 * `effect.each-player-choose-nonland-keep`: "each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then
 * sacrifices the rest" (Cataclysmic Gearhulk; CR 608.2d, 701.21a, 101.4: each player in turn order, starting with the active player, chooses among their own nonland permanents one
 * of each of the types the text lists, then each sacrifices every other nonland permanent they control; a land is never chosen nor sacrificed). The engine's `sparePermanents` with
 * `own` for each player and `nonland`. Not read: another set or order of types, another chooser, "the rest" of all permanents, a second instruction on the sentence.
 */
export const EFFECT_EACH_PLAYER_CHOOSE_NONLAND_KEEP = defineRule<Clauses>({
  id: 'effect.each-player-choose-nonland-keep',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.21a (Sacrifice)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: [
    'each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest',
    'Each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest',
  ],
  rejects: [
    'each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control',
    'each opponent chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest',
    'each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the permanents they control, then sacrifices the rest',
    'each player chooses an artifact, a creature, and a planeswalker from among the nonland permanents they control, then sacrifices the rest',
    'each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest and draws a card',
    'each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the others',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.each-player-choose-nonland-keep';
    const r = spanned(
      pattern(
        new RegExp(
          `each player chooses an artifact, a creature, an enchantment, and a planeswalker from among the nonland permanents they control, then sacrifices the rest${BOUNDARY}(?! and)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = r.value.span;
    const types: IrArg = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: [...SPARE_TYPES],
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'sparePermanents',
          {
            types,
            eachPlayer: flag(id, true, span),
            nonland: flag(id, true, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.while-tapped-lose-abilities`: "for as long as ~ remains tapped, another target permanent loses all abilities and can't attack or block" (Immovable Rod; CR 611.2b: the
 * effects last while the permanent with the ability stays tapped and end, for good, as it untaps or leaves the battlefield; if it is already untapped as the ability resolves they do
 * nothing; CR 613.1f layer 6; CR 613.11: the restrictions are no abilities, so losing all abilities does not take them away). The engine's `loseAllAbilities` and two `restrict`s
 * (`cantAttack`, `cantBlock`) of the one target, with the duration `forAsLongAsThisRemainsTapped`. Not read: another duration, a plural or "up to" object, other restrictions.
 */
export const EFFECT_WHILE_TAPPED_LOSE_ABILITIES = defineRule<Clauses>({
  id: 'effect.while-tapped-lose-abilities',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.11 (Interaction of Continuous Effects)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 509.1a (Declare Blockers Step)',
  ],
  examples: [
    "for as long as ~ remains tapped, another target permanent loses all abilities and can't attack or block",
    'For as long as ~ remains tapped, target creature loses all abilities and can’t attack or block',
  ],
  rejects: [
    "for as long as ~ remains tapped, another target permanent loses all abilities and can't attack",
    'for as long as ~ remains tapped, another target permanent loses all abilities',
    "for as long as ~ remains untapped, another target permanent loses all abilities and can't attack or block",
    "for as long as ~ remains tapped, up to two target permanents lose all abilities and can't attack or block",
    "for as long as ~ remains tapped, another target permanent loses all abilities and can't attack or block and draw a card",
    "another target permanent loses all abilities and can't attack or block",
  ],
  parse: (ctx, pos) => {
    const rule = 'effect.while-tapped-lose-abilities';
    const lead = spanned(pattern(/for as long as ~ remains tapped, /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const object = refuseAt(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      (n) => !n.plural && !n.upTo,
      (_n, _ctx, start) => start,
    )(ctx, lead.pos);
    if (!object.ok) return object;
    const loses = spanned(literal(' loses all abilities and'))(ctx, object.pos);
    if (!loses.ok) return loses;
    const cant = spanned(pattern(new RegExp(` can['’]t attack or block${BOUNDARY}`, 'iu')))(
      ctx,
      loses.pos,
    );
    if (!cant.ok) return cant;
    const span = { start: pos, end: cant.pos };
    const duration: IrDuration = { kind: 'duration', scope: 'whileSelfTapped', span, rule };
    const restriction = (kind: 'cantAttack' | 'cantBlock'): IrArg => ({
      kind: 'restrictionKind',
      restriction: kind,
      span: cant.value.span,
      rule,
    });
    const clauses: IrClause[] = [
      {
        ...makeClause(rule, 'loseAllAbilities', { objects: object.value }, loses.value.span),
        duration,
        connector: 'and',
      },
      {
        ...makeClause(
          rule,
          'restrict',
          { objects: object.value, restriction: restriction('cantAttack') },
          cant.value.span,
        ),
        duration,
        connector: 'and',
      },
      {
        ...makeClause(
          rule,
          'restrict',
          { objects: object.value, restriction: restriction('cantBlock') },
          cant.value.span,
        ),
        duration,
      },
    ];
    return { ok: true, value: clauses, pos: cant.pos };
  },
});

export const DOD_STATICS_EFFECT_RULES = [
  EFFECT_GAIN_IT_AND_GROUP,
  EFFECT_EACH_PLAYER_CHOOSE_NONLAND_KEEP,
  EFFECT_WHILE_TAPPED_LOSE_ABILITIES,
];
