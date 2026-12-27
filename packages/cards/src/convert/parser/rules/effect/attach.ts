/**
 * `effect.attach`: "attach ~ to target creature you control", "attach it to target creature you
 * control" (CR 701.3: to attach an Aura or Equipment to an object means to take it from where it is
 * and put it onto that object). The object attached is `~` or the pronoun the binding pass reads as
 * `~` (the Equipment that just entered); the destination is a target chosen as the ability goes on
 * the stack (CR 603.3d, 115.1). Moving an Equipment onto a creature it cannot be attached to does
 * nothing (CR 701.3b). Since stage P48 (D-205) the destination may also be "it": the token the same sentence made ("When ~ enters, create a 2/2
 * red Dwarf creature token, then attach ~ to it", CR 111.2, 400.7j), which the binding pass finds as the token of the clause before it and the
 * lowering reads as the engine's `moved`; where nothing made a token, "it" is an unbound reference and the line is not read.
 */
import {
  choice,
  literal,
  map,
  pattern,
  quiet,
  refuseAt,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

/** "it" as the token the sentence made: an anaphor the binding pass resolves to the token as it does "that token". */
const IT_AS_TOKEN = map(
  // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": "the token" is the one the sentence before made, as "it" is.
  spanned(pattern(new RegExp(`(?:it|the token)${BOUNDARY}`, 'iu'))),
  ({ span, value }): IrNoun => ({
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: 'that token' },
    ...(/^it/iu.test(value[0]) ? { itWord: true as const } : {}),
    upTo: false,
    plural: false,
    other: false,
    span,
    rule: 'effect.attach',
  }),
);

export const EFFECT_ATTACH = defineRule<Clauses>({
  id: 'effect.attach',
  family: 'effect',
  leading: ['attach'],
  cites: [
    'CR 701.3 (Attach)',
    'CR 701.3b (Attach)',
    'CR 301.5 (Artifacts)',
    'CR 603.3d (Handling Triggered Abilities)',
  ],
  examples: [
    'attach ~ to target creature you control',
    'attach it to target creature you control',
    'attach that Equipment to target creature you control',
    'attach ~ to target legendary creature you control',
    'attach ~ to target creature',
    'attach ~ to it',
    // D-406 (CR 303.4j): the permanent a trigger is about.
    'attach ~ to that creature',
    'attach ~ to that permanent',
    // Limit Break deck, group 1: the Equipment are targets of the ability.
    'attach up to one target Equipment you control to target Rebel you control',
    'attach up to one target Equipment you control to it',
    'attach any number of target Equipment to it',
    'attach target Equipment to target creature',
    'attach target Aura or Equipment attached to a creature you control to target creature you control',
    // Thieving Skydiver (CR 701.3): the permanent with the ability is what the Equipment is attached to.
    'attach it to ~',
    // Goblin Plate Mail (CR 701.47a): the Army the amass before it chose.
    'attach ~ to the amassed Army',
    // Balan, Wandering Knight (CR 701.3a): every Equipment the player controls.
    'attach all Equipment you control to ~',
    'attach all Equipment you control to target creature',
  ],
  rejects: [
    'attach ~ to ~',
    'attach it to ~ and ~',
    'attach target Equipment to ~ or ~',
    'attach ~',
    'attach ~ to each creature you control',
    'attach ~ to two target creatures',
    'attach all Equipment you control to each creature',
    'attach ~ to target creature you control or',
    'attach ~ to its',
    'attach ~ to them',
    'attach ~ to itself',
    'attach ~ to that creature card',
    'attach ~ to that creatures',
    'attach ~ to those creatures',
  ],
  parse: single(
    'effect.attach',
    satisfy(
      sequence(
        literal('attach '),
        // Limit Break deck, group 1 (CR 701.3, 115.1): the Equipment may be targets, "attach up to one target Equipment you control to target Rebel you control",
        // "attach any number of target Equipment to it".
        choice(
          // Halvar, God of Battle: "attach target Aura or Equipment attached to a creature you control to target creature you control", tried before the plain target, which stops at "attached".
          family<IrNoun>('noun', { only: ['noun.target-attached-to-creature'] }),
          family<IrNoun>('noun', {
            only: [
              'noun.self',
              'noun.it',
              // Hammer of Nazahn (CR 603.3d): "attach that Equipment to target creature you control", the Equipment the trigger is about.
              'noun.that-object',
              'noun.target-permanent',
              'noun.any-number-targets',
              // Balan, Wandering Knight: "attach all Equipment you control to ~".
              'noun.all-permanents',
            ],
          }),
        ),
        literal(' to '),
        // One object: an Equipment moves to one creature.
        choice(
          refuseAt(
            family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
            (n) => !n.plural,
            (_n, _ctx, start) => start,
          ),
          // D-406: "attach ~ to that creature": the object an earlier part of the text named, which the binding pass makes the permanent the trigger is about.
          family<IrNoun>('noun', { only: ['noun.that-object'] }),
          IT_AS_TOKEN,
          // Thieving Skydiver (CR 701.3, 701.3b): "attach it to ~": the permanent with the ability is what the Equipment is attached to; `~` itself is not attached to itself.
          family<IrNoun>('noun', { only: ['noun.self'] }),
          // Goblin Plate Mail (CR 701.47a, 701.3): "then attach ~ to the amassed Army": the Army the amass before it chose.
          family<IrNoun>('noun', { only: ['noun.amassed-army'] }),
        ),
      ),
      // `~` is the destination only of another object ("attach ~ to ~" is no instruction the game can follow).
      ([, object, , to]) => !(object.rule === 'noun.self' && to.rule === 'noun.self'),
    ),
    ([, object, , to]) => ({ verb: 'attach', args: { object, to } }),
  ),
});

/**
 * `effect.unattach`: "unattach ~" (CR 701.3d, 701.3: the Aura or Equipment becomes unattached from the permanent it is attached to and stays on the battlefield; Elbrus, the Binding Blade).
 * The object is the permanent with the ability. Not read: another object ("unattach it", "unattach target Equipment", "unattach all Equipment"), a source named ("unattach ~ from it").
 */
export const EFFECT_UNATTACH = defineRule<Clauses>({
  id: 'effect.unattach',
  family: 'effect',
  leading: ['unattach'],
  cites: ['CR 701.3d (Attach)', 'CR 701.3 (Attach)'],
  examples: ['unattach ~'],
  rejects: [
    'unattach',
    'unattach it',
    'unattach target Equipment',
    'unattach all Equipment',
    'unattach ~ from it',
    'unattach ~ and ~',
    'unattach each Equipment',
  ],
  parse: single(
    'effect.unattach',
    sequence(literal('unattach '), family<IrNoun>('noun', { only: ['noun.self'] })),
    ([, object]) => ({ verb: 'unattach', args: { object } }),
  ),
});

/**
 * `effect.attach-equipment-to-it`: "(You may) attach an Equipment you control to it." (Nahiri, the Lithomancer; CR 701.3, 608.2d, 301.5): the controller chooses up to one of the
 * Equipment they control as the instruction is carried out, and it is attached to the token "it" names (one that cannot be attached does not move, CR 701.3b). The sentence reads the
 * "you may"; the lowering runs only the offer. Not read: "a target Equipment", another controller, another kind, another host.
 */
export const EFFECT_ATTACH_EQUIPMENT_TO_IT = defineRule<Clauses>({
  id: 'effect.attach-equipment-to-it',
  family: 'effect',
  leading: ['attach'],
  cites: [
    'CR 701.3 (Attach)',
    'CR 701.3b (Attach)',
    'CR 301.5 (Artifacts)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['attach an Equipment you control to it'],
  rejects: [
    'attach an Equipment to it',
    'attach target Equipment you control to it',
    'attach an Aura you control to it',
    'attach an Equipment you control to ~',
    'attach an Equipment you control to target creature',
    'attach an Equipment you control to it and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.attach-equipment-to-it';
    const r = quiet(
      sequence(
        spanned(pattern(/attach an Equipment you control to /iu)),
        IT_AS_TOKEN,
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, to] = r.value;
    const equipment: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { subtypes: ['Equipment'], controller: 'you', raw: 'Equipment you control' },
      upTo: false,
      plural: false,
      other: false,
      span: head.span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'attachOneEquipment',
          { objects: equipment, to },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ATTACH_RULES = [EFFECT_ATTACH, EFFECT_UNATTACH, EFFECT_ATTACH_EQUIPMENT_TO_IT];
