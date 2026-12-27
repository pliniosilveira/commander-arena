/**
 * Effect rules of Armed and Armored (Buckle Up deck): "Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any number of Equipment you
 * control to it." The three sentences are three instructions: a group becomes artifact creatures, one permanent is chosen as the instruction is carried out (not a target), and
 * Equipment is attached to it.
 */
import { fail, literal, optional, pattern, sequence } from '../../combinators';
import type { IrBasePt, IrDuration, IrNoun, IrTypeList } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';
import { PLURAL_STARTS } from './pump';

const BECOME_ID = 'effect.group-become-artifact-creatures';

/**
 * `effect.group-become-artifact-creatures`: "Vehicles you control become artifact creatures until end of turn" (CR 205.1b: they keep every card type and subtype they had and are also
 * creatures; CR 613.1d: layer 4; CR 611.2a, 611.2c: the permanents are those the group names as the effect resolves, so a permanent that arrives later is not affected). A group
 * of permanents named by a plural phrase ("Vehicles you control"), the plural verb and a duration. The engine's additive `setTypes` of an `each` selector. Not read: a singular subject
 * (`effect.becomes`), numbers before "artifact" (`effect.each-becomes`), a creature type, a color, "in addition to", no duration, the singular verb, "become" with no plural noun.
 */
export const EFFECT_GROUP_BECOME_ARTIFACT_CREATURES = defineRule<Clauses>({
  id: BECOME_ID,
  family: 'effect',
  leading: [...PLURAL_STARTS, 'vehicles'],
  cites: [
    'CR 205.1b (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    'Vehicles you control become artifact creatures until end of turn',
    'artifacts you control become artifact creatures until end of turn',
    'Artifacts you control become artifact creatures with base power and toughness 5/5 until end of turn',
  ],
  rejects: [
    'Vehicles you control become artifact creatures',
    'Vehicles you control become artifact creatures until your next turn',
    'Vehicles you control becomes artifact creatures until end of turn',
    'Vehicles you control become 4/4 artifact creatures until end of turn',
    'Vehicles you control become artifact creatures in addition to their other types until end of turn',
    'Vehicles you control become Golem artifact creatures until end of turn',
    'Vehicles you control become artifacts until end of turn',
    'Vehicles you control become creatures until end of turn',
    'target Vehicle you control becomes an artifact creature until end of turn',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
      spanned(pattern(new RegExp(` become artifact creatures${BOUNDARY}`, 'iu'))),
      // Tezzeret the Seeker (CR 613.4b): "with base power and toughness 5/5".
      optional(
        spanned(pattern(/ with base power and toughness (\d+)\/(\d+)(?![\p{L}\p{N}/])/u)),
        null,
      ),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, verb, pt, , duration] = r.value;
    if (!subject.plural) return fail(ctx, pos);
    const types: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      cardTypes: ['artifact', 'creature'],
      additive: true,
      span: verb.span,
      rule: BECOME_ID,
    };
    const basePt: IrBasePt | undefined =
      pt === null
        ? undefined
        : {
            kind: 'basePt',
            power: Number(pt.value[1]),
            toughness: Number(pt.value[2]),
            span: pt.span,
            rule: BECOME_ID,
          };
    const clause = makeClause(
      BECOME_ID,
      'becomes',
      { objects: subject, types, ...(basePt === undefined ? {} : { basePt }) },
      verb.span,
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

const CHOOSE_ID = 'effect.choose-a-permanent-you-control';

/**
 * `effect.choose-a-permanent-you-control`: "choose a Dwarf you control" (CR 608.2d: as the instruction is carried out its controller chooses one permanent they control that matches; it
 * is not a target, CR 115.1, so nothing stops it from having hexproof; with none that matches nothing is chosen and the instructions that name it do nothing). The engine's
 * `chooseObjects` of one permanent, which a later "it" names (`lower.choose-a-permanent`). Not read: "target", another controller, a number, "another", "up to", "any number", a second
 * instruction joined to it.
 */
export const EFFECT_CHOOSE_A_PERMANENT_YOU_CONTROL = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: [
    'choose a Dwarf you control',
    'Choose a creature you control',
    'choose an artifact you control',
  ],
  rejects: [
    'choose a Dwarf',
    'choose a Dwarf an opponent controls',
    'choose target Dwarf you control',
    'choose another Dwarf you control',
    'choose two Dwarves you control',
    'choose up to one Dwarf you control',
    'choose any number of Dwarves you control',
    'choose a Dwarf you control and draw a card',
    'choose a creature or planeswalker you control',
    'choose a Banana you control',
  ],
  parse: single(
    CHOOSE_ID,
    // The noun rule of "a permanent" names the filter; only "you control" is read here (a choice among another player's permanents is another effect).
    (ctx, pos) => {
      const r = sequence(
        literal('choose '),
        family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
        pattern(/(?=\.|$)/u),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects] = r.value;
      if (
        objects.filter.controller !== 'you' ||
        objects.plural ||
        objects.other ||
        objects.upTo ||
        objects.count !== undefined ||
        // One kind of permanent: "a creature or planeswalker you control" is read by the rule of the card that says it (Gideon's Sacrifice).
        objects.filter.anyOf !== undefined ||
        (objects.filter.types?.length ?? 0) + (objects.filter.subtypes?.length ?? 0) > 1
      ) {
        return fail(ctx, pos);
      }
      return { ok: true, value: objects, pos: r.pos };
    },
    (objects) => ({ verb: 'chooseAPermanent', args: { objects } }),
  ),
});

const ATTACH_ID = 'effect.attach-any-number-of-equipment-to-it';

/**
 * `effect.attach-any-number-of-equipment-to-it`: "attach any number of Equipment you control to it" (CR 701.3, 608.2d, 301.5: the controller chooses none, some or all of the Equipment
 * they control as the instruction is carried out, and each is attached to the permanent "it" names; one that cannot be attached to it does not move, CR 701.3b). "It" is the permanent an
 * earlier instruction chose; with none chosen nothing is attached. The engine's `chooseObjects` of any number of Equipment and an `attach` of them to the chosen permanent. Not read:
 * "target", another controller, "all", a number, another kind of permanent, a destination other than "it".
 */
export const EFFECT_ATTACH_ANY_NUMBER_OF_EQUIPMENT = defineRule<Clauses>({
  id: ATTACH_ID,
  family: 'effect',
  leading: ['attach'],
  cites: [
    'CR 701.3 (Attach)',
    'CR 701.3b (Attach)',
    'CR 301.5 (Artifacts)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['attach any number of Equipment you control to it'],
  rejects: [
    'attach any number of Equipment to it',
    'attach any number of target Equipment you control to it',
    'attach all Equipment you control to it',
    'attach two Equipment you control to it',
    'attach any number of Auras you control to it',
    'attach any number of Equipment an opponent controls to it',
    'attach any number of Equipment you control to ~',
    'attach any number of Equipment you control to target creature you control',
    'attach any number of Equipment you control to it and draw a card',
    'attach any number of Equipment you control to them',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/attach any number of Equipment you control to /iu)),
      spanned(pattern(new RegExp(`it${BOUNDARY}`, 'iu'))),
      pattern(/(?=\.|$)/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, it] = r.value;
    const equipment: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { subtypes: ['Equipment'], controller: 'you', raw: 'Equipment you control' },
      upTo: false,
      plural: true,
      other: false,
      span: head.span,
      rule: ATTACH_ID,
    };
    const to: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: it.span,
      rule: ATTACH_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ATTACH_ID,
          'attachAnyNumber',
          { objects: equipment, to },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const VEHICLE_ANIMATE_EFFECT_RULES = [
  EFFECT_GROUP_BECOME_ARTIFACT_CREATURES,
  EFFECT_CHOOSE_A_PERMANENT_YOU_CONTROL,
  EFFECT_ATTACH_ANY_NUMBER_OF_EQUIPMENT,
].map(quietly);
