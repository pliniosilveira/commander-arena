/**
 * Effect rules of Armed and Armored (Buckle Up deck): "Vehicles you control become artifact creatures until end of turn. Choose a Dwarf you control. Attach any number of Equipment you
 * control to it." The three sentences are three instructions: a group becomes artifact creatures, one permanent is chosen as the instruction is carried out (not a target), and
 * Equipment is attached to it.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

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
    'choose an artifact or creature you control',
  ],
  rejects: [
    'choose a Dwarf',
    'choose a Dwarf an opponent controls',
    'choose target Dwarf you control',
    'choose another Dwarf you control',
    'choose two Dwarves you control',
    'choose a creature or planeswalker you control',
    'choose up to one Dwarf you control',
    'choose any number of Dwarves you control',
    'choose a Dwarf you control and draw a card',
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
        // One kind of permanent, or a choice of card types ("an artifact or creature you control", Season of Weaving); "a creature or planeswalker you control" is
        // read by the rule of the card that says it, with the sentence after it (Gideon's Sacrifice).
        objects.filter.anyOf?.some((member) => member.types?.includes('planeswalker')) === true ||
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
  EFFECT_CHOOSE_A_PERMANENT_YOU_CONTROL,
  EFFECT_ATTACH_ANY_NUMBER_OF_EQUIPMENT,
].map(quietly);
