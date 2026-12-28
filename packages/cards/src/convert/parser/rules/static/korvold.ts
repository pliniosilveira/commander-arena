/**
 * Static ability rules of stage P37 (D-180): the Korvold deck's slice of triggers and small statics. "Lands you control enter untapped."
 * (CR 614.1c, 614.12: a replacement effect of a permanent on the battlefield for the permanents that enter) and "Your opponents can't cast spells
 * during your turn." (CR 101.2, 604.1), alone and as the statement of "As long as ~ is attached to a creature, ..." (`conditional.ts`).
 */
import { fail, literal, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { permanentPhrase } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { staticOf } from './angels-words';
import { spellSubject } from './cost';
import type { StaticUnit } from './grants';

const PERIOD = literal('.');

/** The controller of the permanent, said as "you": the opponents are the ones the effect is about. */
function youNoun(rule: string, pos: number, end: number): IrNoun {
  return {
    kind: 'noun',
    det: 'you',
    filter: { raw: 'your opponents' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end },
    rule,
  };
}

const OPPONENTS_CANT_CAST_WORDS =
  /your opponents can['’]t cast spells during your turn(?![\p{L}\p{N}])/iu;

/**
 * The unit of "Your opponents can't cast spells during your turn", before its period: what `static.conditional-prefix` and
 * `static.conditional-suffix` read as a statement of their own.
 */
export const OPPONENTS_CANT_CAST_UNIT = (
  ctx: Parameters<ReturnType<typeof pattern>>[0],
  pos: number,
) => {
  const r = pattern(OPPONENTS_CANT_CAST_WORDS)(ctx, pos);
  if (!r.ok) return r;
  const value: StaticUnit = {
    noun: youNoun('static.opponents-cant-cast', pos, r.pos),
    effects: [{ kind: 'opponentsCantCast' }],
  };
  return { ok: true as const, value, pos: r.pos };
};

/**
 * `static.opponents-cant-cast`: "Your opponents can't cast spells during your turn." (CR 101.2, 604.1: while the permanent has the ability, no
 * opponent of its controller can cast a spell in a turn of the controller, by any means; abilities and lands are not spells). The subject is the
 * controller of the permanent. Not read: "each opponent", "target opponent", another time ("during their turn"), "spells with ...", "or activate
 * abilities", and a statement of another subject.
 */
export const STATIC_OPPONENTS_CANT_CAST = defineRule<IrStatic>({
  id: 'static.opponents-cant-cast',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    "Your opponents can't cast spells during your turn.",
    'Your opponents can’t cast spells during your turn.',
  ],
  rejects: [
    "Your opponents can't cast spells during your turn",
    "Each opponent can't cast spells during your turn.",
    "Your opponents can't cast spells.",
    "Your opponents can't cast spells during their turn.",
    "Your opponents can't cast creature spells during your turn.",
    "Your opponents can't cast spells or activate abilities during your turn.",
    "You can't cast spells during your turn.",
    "Your opponents can't cast spells during your turn and draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = OPPONENTS_CANT_CAST_UNIT(ctx, pos);
    if (!r.ok) return r;
    const end = PERIOD(ctx, r.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: staticOf('static.opponents-cant-cast', r.value.noun, r.value.effects, pos, end.pos),
      pos: end.pos,
    };
  },
});

/**
 * `static.opponents-cast-at-sorcery-speed`: "Each opponent can cast spells only any time they could cast a sorcery." (Teferi, Time Raveler; CR 101.2, 307.1, 604.1). Not read:
 * "your opponents", "players", another timing, abilities.
 */
export const STATIC_OPPONENTS_CAST_AT_SORCERY_SPEED = defineRule<IrStatic>({
  id: 'static.opponents-cast-at-sorcery-speed',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 307.1 (Sorceries)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['Each opponent can cast spells only any time they could cast a sorcery.'],
  rejects: [
    'Each opponent can cast spells only any time they could cast a sorcery',
    'Each player can cast spells only any time they could cast a sorcery.',
    'Each opponent can cast creature spells only any time they could cast a sorcery.',
    'Each opponent can activate abilities only any time they could cast a sorcery.',
    'Each opponent can cast spells only during their turn.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.opponents-cast-at-sorcery-speed';
    const r = pattern(/each opponent can cast spells only any time they could cast a sorcery\./iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        id,
        youNoun(id, pos, r.pos),
        [{ kind: 'opponentsCantCast', sorcerySpeed: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.spend-mana-as-any-color`: "You may spend mana as though it were mana of any color." (Chromatic Orrery; CR 609.4b, 604.1). Not read: a restriction of what the mana is
 * spent on ("to cast ...", "to activate ..."), "any type", another player.
 */
export const STATIC_SPEND_MANA_AS_ANY_COLOR = defineRule<IrStatic>({
  id: 'static.spend-mana-as-any-color',
  family: 'static',
  leading: ['you', 'players'],
  cites: ['CR 609.4b (Effects)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    'You may spend mana as though it were mana of any color.',
    'You may spend mana as though it were mana of any color to activate abilities of creatures you control.',
    // Mycosynth Lattice (CR 609.4b): every player.
    'Players may spend mana as though it were mana of any color.',
  ],
  rejects: [
    'You may spend mana as though it were mana of any color',
    'You may spend mana as though it were mana of any type.',
    'You may spend mana as though it were mana of any color to cast creature spells.',
    'You may spend mana as though it were mana of any color to activate abilities of creatures.',
    'You may spend mana as though it were mana of any color to activate abilities of lands you control.',
    'Players may spend mana as though it were mana of any color to activate abilities of creatures you control.',
    'Opponents may spend mana as though it were mana of any color.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.spend-mana-as-any-color';
    const all = pattern(/players may spend mana as though it were mana of any color\./iu)(ctx, pos);
    if (all.ok) {
      const subject: IrNoun = { ...youNoun(id, pos, all.pos), det: 'eachPlayer', plural: true };
      return {
        ok: true,
        value: staticOf(id, subject, [{ kind: 'spendAnyColor', players: true }], pos, all.pos),
        pos: all.pos,
      };
    }
    const r = pattern(
      /you may spend mana as though it were mana of any color( to activate abilities of creatures you control)?\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const creatures = ctx.text.slice(pos, r.pos).toLowerCase().includes('to activate abilities');
    const abilitiesOf: IrNoun = {
      ...youNoun(id, pos, r.pos),
      det: 'each',
      filter: { types: ['creature'], controller: 'you', raw: 'creatures you control' },
      plural: true,
    };
    const effect = creatures
      ? ({ kind: 'spendAnyColor', abilitiesOf } as const)
      : ({ kind: 'spendAnyColor' } as const);
    return {
      ok: true,
      value: staticOf(id, youNoun(id, pos, r.pos), [effect], pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.opponents-cant-cast-or-activate`: "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments." (Grand Abolisher; CR 101.2,
 * 604.1, 602.5, 605.1a: while the permanent has the ability, no opponent of its controller casts a spell or activates an ability, a mana ability included, of an artifact, a creature or an
 * enchantment in a turn of the controller). The subject is the controller of the permanent. Not read: another list of types or order, "each opponent", another time, "spells" alone
 * (`static.opponents-cant-cast`), a statement of another subject, words after it.
 */
export const STATIC_OPPONENTS_CANT_CAST_OR_ACTIVATE = defineRule<IrStatic>({
  id: 'static.opponents-cant-cast-or-activate',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 601.2 (Casting Spells)',
    'CR 602.5 (Activating Activated Abilities)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments.",
    'During your turn, your opponents can’t cast spells or activate abilities of artifacts, creatures, or enchantments.',
  ],
  rejects: [
    "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments",
    "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, and enchantments.",
    "During your turn, your opponents can't cast spells or activate abilities of creatures.",
    "During your turn, each opponent can't cast spells or activate abilities of artifacts, creatures, or enchantments.",
    "During their turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments.",
    "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments and draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /during your turn, your opponents can['’]t cast spells or activate abilities of artifacts, creatures, or enchantments\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.opponents-cant-cast-or-activate',
        youNoun('static.opponents-cant-cast-or-activate', pos, r.pos),
        [
          {
            kind: 'opponentsCantCast',
            activateAbilitiesOf: ['artifact', 'creature', 'enchantment'],
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.group-enters-untapped`: "Lands you control enter untapped." (CR 614.1c, 614.12, 616.1: a replacement effect of the permanent for the
 * permanents that enter under its controller's control; they enter untapped whatever else would have them enter tapped). The permanents are a
 * plural group (`noun.plain-permanents`) of the controller's own: "Lands you control", "Creatures you control". Not read: a group with no
 * controller or an opponent's ("Lands enter untapped", "Lands your opponents control enter untapped"), "other", "tapped", a condition ("unless").
 */
export const STATIC_GROUP_ENTERS_UNTAPPED = defineRule<IrStatic>({
  id: 'static.group-enters-untapped',
  family: 'static',
  leading: [],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Lands you control enter untapped.',
    'Creatures you control enter untapped.',
    'Artifacts you control enter untapped.',
    'Basic lands you control enter untapped.',
  ],
  rejects: [
    'Lands you control enter untapped',
    'Lands enter untapped.',
    'Lands your opponents control enter untapped.',
    'Other lands you control enter untapped.',
    'Lands you control enter tapped.',
    'Lands you control enter untapped unless you control a Forest.',
    'Lands you control enter untapped and gain 1 life.',
    'Land you control enters untapped.',
    'Lands you control enter the battlefield untapped.',
    'You enter untapped.',
  ],
  parse: (ctx, pos) => {
    const subject = quiet(family<IrNoun>('noun', { only: ['noun.plain-permanents'] }))(ctx, pos);
    if (!subject.ok) return subject;
    // The permanents are the controller's own: "you control" is part of the phrase.
    if (subject.value.filter.controller !== 'you' || subject.value.other) return fail(ctx, pos);
    const words = literal(' enter untapped.')(ctx, subject.pos);
    if (!words.ok) return words;
    return {
      ok: true,
      value: staticOf(
        'static.group-enters-untapped',
        subject.value,
        [{ kind: 'groupEntersUntapped' }],
        pos,
        words.pos,
      ),
      pos: words.pos,
    };
  },
});

/** "Creatures your opponents control enter tapped." and, with no controller named, "Creatures enter tapped." (every creature, whoever controls it). */
export const STATIC_GROUP_ENTERS_TAPPED = defineRule<IrStatic>({
  id: 'static.group-enters-tapped',
  family: 'static',
  leading: [],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Creatures your opponents control enter tapped.',
    'Artifacts your opponents control enter tapped.',
    'Creatures enter tapped.',
    'Artifacts and creatures your opponents control enter tapped.',
    'Artifacts, creatures, and lands your opponents control enter tapped.',
    'Creatures and nonbasic lands your opponents control enter tapped.',
    'Artifacts and lands enter tapped.',
  ],
  rejects: [
    'Artifacts and creatures you control enter tapped.',
    'Artifacts or creatures your opponents control enter tapped.',
    'Creatures your opponents control enter tapped',
    'Creatures enter tapped',
    'Creatures you control enter tapped.',
    'Other creatures your opponents control enter tapped.',
    'Creatures your opponents control enter untapped.',
    'Creatures your opponents control enter tapped unless you control a Forest.',
    'Creatures your opponents control enter tapped and gain 1 life.',
    'Creature your opponents control enters tapped.',
  ],
  parse: (ctx, pos) => {
    const subject = quiet(
      family<IrNoun>('noun', { only: ['noun.plain-permanents', 'noun.type-union-plural'] }),
    )(ctx, pos);
    const controller = subject.ok ? subject.value.filter.controller : undefined;
    if (
      !subject.ok ||
      (controller !== 'opponent' && controller !== undefined) ||
      subject.value.other
    ) {
      return fail(ctx, pos);
    }
    const words = literal(' enter tapped.')(ctx, subject.pos);
    if (!words.ok) return words;
    return {
      ok: true,
      value: staticOf(
        'static.group-enters-tapped',
        subject.value,
        [{ kind: 'groupEntersTapped' }],
        pos,
        words.pos,
      ),
      pos: words.pos,
    };
  },
});

/**
 * `static.group-enters-as-creature`: "As a historic permanent you control enters, it becomes a 7/7 Dinosaur creature in addition to its other types." (Displaced Dinosaurs; CR 614.1c,
 * 614.12, 613.2a). Only "you control", one creature type, fixed numbers and "in addition to its other types".
 */
export const STATIC_GROUP_ENTERS_AS_CREATURE = defineRule<IrStatic>({
  id: 'static.group-enters-as-creature',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
  ],
  examples: [
    'As a historic permanent you control enters, it becomes a 7/7 Dinosaur creature in addition to its other types.',
  ],
  rejects: [
    'As a historic permanent an opponent controls enters, it becomes a 7/7 Dinosaur creature in addition to its other types.',
    'As a historic permanent you control enters, it becomes a 7/7 Dinosaur creature.',
    'As a historic permanent you control enters, it becomes a 7/7 Dinosaur creature in addition to its other types',
    'Whenever a historic permanent you control enters, it becomes a 7/7 Dinosaur creature in addition to its other types.',
    'As a historic permanent you control enters, it becomes a X/X Dinosaur creature in addition to its other types.',
  ],
  parse: (ctx, pos) => {
    const lead = literal('as a ')(ctx, pos);
    if (!lead.ok) return lead;
    const subject = quiet(permanentPhrase(false, 'all'))(ctx, lead.pos);
    if (!subject.ok) return subject;
    if (subject.value.controller !== 'you') return fail(ctx, subject.pos);
    const rest = pattern(
      / enters, it becomes a (\d+)\/(\d+) (\p{Lu}\p{L}+) creature in addition to its other types\./u,
    )(ctx, subject.pos);
    if (!rest.ok) return rest;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: subject.value,
      upTo: false,
      plural: false,
      other: false,
      span: { start: lead.pos, end: subject.pos },
      rule: 'static.group-enters-as-creature',
    };
    return {
      ok: true,
      value: staticOf(
        'static.group-enters-as-creature',
        noun,
        [
          {
            kind: 'groupEntersAsCreature',
            power: Number(rest.value[1]),
            toughness: Number(rest.value[2]),
            subtypes: [rest.value[3] ?? ''],
          },
        ],
        pos,
        rest.pos,
      ),
      pos: rest.pos,
    };
  },
});

/**
 * `static.spells-cant-be-countered`: "Creature spells you control can't be countered." (stage P40, D-186, CR 101.2, 604.1, 701.6a: while the
 * permanent has the ability, a spell of its controller that the subject describes is not countered; it stays on the stack and resolves). The
 * subject is the kind of spell and "you control": a card type or a subtype ("Creature spells", "Dragon spells"), a list of them, "noncreature",
 * or none ("Spells you control"). The spell's own "can't be countered" is `static.self`. Without "you control" ("Spells can't be countered.") every spell is
 * meant, whoever controls it. "With power N or greater" after "Creature spells" (Spellbreaker Behemoth) is the one quality read. Not read: another controller ("Spells your opponents
 * control"), "you cast", another quality of the spell ("with mana value 4 or greater", "that target ..."), "unless", and "or" in a list of types.
 */
export const STATIC_SPELLS_CANT_BE_COUNTERED = defineRule<IrStatic>({
  id: 'static.spells-cant-be-countered',
  family: 'static',
  leading: [],
  cites: ['CR 101.2 (Golden Rules)', 'CR 701.6a (Counter)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Instant, sorcery, and Dragon spells you control can't be countered.",
    "Creature spells you control can't be countered.",
    'Creature spells you control can’t be countered.',
    "Spells you control can't be countered.",
    "Spells can't be countered.",
    "Creature spells can't be countered.",
    "Noncreature spells you control can't be countered.",
    "Dragon spells you control can't be countered.",
    "Instant and sorcery spells you control can't be countered.",
    // Spellbreaker Behemoth (CR 208.1).
    "Creature spells you control with power 5 or greater can't be countered.",
  ],
  rejects: [
    "Creature spells you control can't be countered",
    "Creature spells your opponents control can't be countered.",
    "Creature spells you cast can't be countered.",
    "Creature spell you control can't be countered.",
    "Creature spells you control can't be countered unless they target a player.",
    "Creature spells you control can't be countered and have flash.",
    "Creature spells you control with mana value 4 or greater can't be countered.",
    "Noncreature spells you control with power 5 or greater can't be countered.",
    "Creature spells you control with power 5 or less can't be countered.",
    "Instant or sorcery spells you control can't be countered.",
    "Creature spells you control can't be copied.",
    "~ can't be countered.",
  ],
  parse: (ctx, pos) => {
    // The subject and "you control can't be countered" are read as one, quietly: a line that merely starts like a subject (a cost reduction,
    // "Creature spells you cast cost {1} less") was never this statement, and its diagnostic must not move.
    const r = sequence(
      quiet(
        sequence(
          spellSubject(),
          pattern(/(?: you control)?(?: with power (\d+) or greater)? can['’]t be countered/iu),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [[filter, words]] = r.value;
    const youControl = /you control/iu.test(words[0]);
    // Spellbreaker Behemoth (CR 208.1, 208.3): "with power 5 or greater": a creature spell has the power printed on it (and what defines it in every zone, the card's ruling).
    const power = words[1] === undefined ? undefined : Number(words[1]);
    if (power !== undefined && !(filter.types ?? []).includes('creature')) return fail(ctx, pos);
    const compared =
      power === undefined
        ? filter
        : { ...filter, power: { cmp: 'atLeast' as const, value: power } };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      // "Spells can't be countered." (CR 101.2, 701.6a): no "you control" names every spell, whoever controls it.
      filter: youControl ? { ...compared, controller: 'you' } : compared,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + filter.raw.length },
      rule: 'static.spells-cant-be-countered',
    };
    return {
      ok: true,
      value: staticOf(
        'static.spells-cant-be-countered',
        subject,
        [{ kind: 'spellsCantBeCountered' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.pt-times-attacked`: "Each creature you control gets +1/+0 for each time it has attacked this turn." (CR 508.1, 611.3a, 613.4c; stage P41,
 * D-188): a bonus for each creature of the group on its own, for each time that creature was declared as an attacker this turn, which follows the
 * turn log and is not locked in. The step is +1 or +0 for each of power and toughness (not both 0); "each creature", with the count of its own
 * attacks. Not read: another step, "they have attacked", a duration, another subject or another count.
 */
export const STATIC_PT_TIMES_ATTACKED = defineRule<IrStatic>({
  id: 'static.pt-times-attacked',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each creature you control gets +1/+0 for each time it has attacked this turn.',
    'Each creature you control gets +1/+1 for each time it has attacked this turn.',
    'Each Zombie you control gets +0/+1 for each time it has attacked this turn.',
  ],
  rejects: [
    'Each creature you control gets +1/+0 for each time it has attacked this turn',
    'Each creature you control gets +2/+0 for each time it has attacked this turn.',
    'Each creature you control gets +0/+0 for each time it has attacked this turn.',
    'Each creature you control gets -1/+0 for each time it has attacked this turn.',
    'Each creature you control gets +1/+0 for each time it has attacked.',
    'Each creature you control gets +1/+0 for each time they have attacked this turn.',
    'Each creature you control gets +1/+0 for each time it has blocked this turn.',
    'Each creature you control get +1/+0 for each time it has attacked this turn.',
    'Each creature you control gets +1/+0 for each time it has attacked this turn until end of turn.',
    'Creatures you control get +1/+0 for each time they have attacked this turn.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(/ gets \+([01])\/\+([01])(?![\p{L}\p{N}/])/u),
      pattern(/ for each time it has attacked this turn(?![\p{L}\p{N}])/iu),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, step] = r.value;
    const power = Number(step[1]);
    const toughness = Number(step[2]);
    if (power === 0 && toughness === 0) return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        'static.pt-times-attacked',
        subject,
        [{ kind: 'ptTimesAttacked', power: power === 1, toughness: toughness === 1 }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.pt-shared-creature-types`: "Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it." (Coat of Arms; CR 205.3m,
 * 611.3a, 613.4c): a bonus for each creature of the group on its own, for each other creature on the battlefield, whoever controls it, that has a creature type that creature has.
 * It follows the board and is not locked in. The step is +1 or +0 for each of power and toughness (not both 0). Not read: another step, "you control", another subject or another count.
 */
export const STATIC_PT_SHARED_CREATURE_TYPES = defineRule<IrStatic>({
  id: 'static.pt-shared-creature-types',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 205.3m (Subtypes)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets +1/+0 for each other creature on the battlefield that shares at least one creature type with it.',
  ],
  rejects: [
    'Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it',
    'Each creature gets +2/+2 for each other creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets +0/+0 for each other creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets -1/-1 for each other creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets +1/+1 for each creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets +1/+1 for each other creature you control that shares at least one creature type with it.',
    'Each creature gets +1/+1 for each other creature on the battlefield that shares a card type with it.',
    'Each creature you control gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it.',
    'Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it until end of turn.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(/ gets \+([01])\/\+([01])(?![\p{L}\p{N}/])/u),
      pattern(
        / for each other creature on the battlefield that shares at least one creature type with it(?![\p{L}\p{N}])/iu,
      ),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, step] = r.value;
    const power = Number(step[1]);
    const toughness = Number(step[2]);
    if (power === 0 && toughness === 0) return fail(ctx, pos);
    // Only creatures: the subject is "each creature" and no other kind.
    if (subject.filter.types?.join() !== 'creature' || subject.filter.controller !== undefined) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: staticOf(
        'static.pt-shared-creature-types',
        subject,
        [{ kind: 'ptSharedCreatureTypes', power: power === 1, toughness: toughness === 1 }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const KORVOLD_STATIC_RULES = [
  STATIC_PT_TIMES_ATTACKED,
  STATIC_PT_SHARED_CREATURE_TYPES,
  STATIC_OPPONENTS_CANT_CAST,
  STATIC_OPPONENTS_CAST_AT_SORCERY_SPEED,
  STATIC_SPEND_MANA_AS_ANY_COLOR,
  STATIC_OPPONENTS_CANT_CAST_OR_ACTIVATE,
  STATIC_GROUP_ENTERS_UNTAPPED,
  STATIC_GROUP_ENTERS_TAPPED,
  STATIC_GROUP_ENTERS_AS_CREATURE,
  STATIC_SPELLS_CANT_BE_COUNTERED,
];
