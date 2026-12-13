/**
 * Effect rules of the creatures with different powers (CR 208.1, 608.2d): Sigarda's Vanguard and Sigardian Zealot ("choose any number of creatures with different powers", whose
 * creatures are the group "those creatures" or "each of them" of the sentence after it names) and Celestial Judgment ("For each different power among creatures on the battlefield, choose
 * a creature with that power. Destroy each creature not chosen this way.").
 */
import { pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const CHOOSE_ID = 'effect.choose-any-number-of-creatures-different-powers';

/**
 * `effect.choose-any-number-of-creatures-different-powers`: "choose any number of creatures with different powers" (CR 608.2d, 208.1: as the instruction is carried out the controller
 * chooses none, some or all of the creatures on the battlefield, whoever controls them, no two with the same power). The engine's `chooseObjects` of creatures, any number, with
 * `differentPowers`; the creatures are the group "those creatures" or "each of them" of the sentence after it names. Not read: another kind of permanent, "target", "you control", another
 * number, no "different powers", a second instruction joined to it.
 */
export const EFFECT_CHOOSE_CREATURES_DIFFERENT_POWERS = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 208.1 (Power/Toughness)'],
  examples: [
    'choose any number of creatures with different powers',
    'Choose any number of creatures with different powers',
  ],
  rejects: [
    'choose any number of creatures',
    'choose any number of creatures with different toughnesses',
    'choose any number of creatures you control with different powers',
    'choose any number of target creatures with different powers',
    'choose any number of permanents with different powers',
    'choose up to two creatures with different powers',
    'choose a creature with a different power',
    'choose any number of creatures with different powers and draw a card',
    'choose any number of creature with different powers',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/choose any number of creatures with different powers(?=\.|$)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const { span } = r.value;
    // The creatures are the group the next sentence names (the binding pass numbers the noun).
    const noun = {
      kind: 'noun' as const,
      det: 'a' as const,
      filter: { types: ['creature' as const], raw: 'creatures' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: CHOOSE_ID,
    };
    return {
      ok: true,
      value: [makeClause(CHOOSE_ID, 'chooseCreaturesDifferentPowers', { objects: noun }, span)],
      pos: r.pos,
    };
  },
});

const PER_POWER_ID = 'effect.for-each-different-power-choose-creature';

/**
 * `effect.for-each-different-power-choose-creature`: "for each different power among creatures on the battlefield, choose a creature with that power" (Celestial Judgment; CR 608.2d,
 * 208.1: the controller chooses as the instruction resolves, not a target, one creature of every power the creatures on the battlefield have). The engine's `chooseObjects` of
 * creatures, exactly one of each power; the creatures not chosen are what the next sentence names. Not read: another group, "you control", another kind of permanent, a number, a
 * second instruction joined to it.
 */
export const EFFECT_FOR_EACH_DIFFERENT_POWER_CHOOSE = defineRule<Clauses>({
  id: PER_POWER_ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 208.1 (Power/Toughness)'],
  examples: [
    'for each different power among creatures on the battlefield, choose a creature with that power',
    'For each different power among creatures on the battlefield, choose a creature with that power',
  ],
  rejects: [
    'for each different power among creatures you control, choose a creature with that power',
    'for each different power among creatures on the battlefield, choose a permanent with that power',
    'for each different power among creatures on the battlefield, choose two creatures with that power',
    'for each different power among creatures on the battlefield, choose target creature with that power',
    'for each different power among creatures on the battlefield choose a creature with that power',
    'for each different toughness among creatures on the battlefield, choose a creature with that toughness',
    'for each different power among creatures on the battlefield, choose a creature with that power and draw a card',
  ],
  parse: single(
    PER_POWER_ID,
    pattern(
      /for each different power among creatures on the battlefield, choose a creature with that power(?![\p{L}\p{N}])(?! (?:and|then))(?=\.|$)/iu,
    ),
    () => ({ verb: 'chooseCreaturePerPower', args: {} }),
  ),
});

const DESTROY_ID = 'effect.destroy-each-creature-not-chosen';

/**
 * `effect.destroy-each-creature-not-chosen`: "destroy each creature not chosen this way" (Celestial Judgment; CR 608.2d, 701.8a): every creature on the battlefield that the choice
 * before it did not choose is destroyed at once. The engine's `destroy` of each creature except the ones chosen; the lowering reads it only after a choice of creatures. Not read: another
 * kind of permanent, "target", "you control", "all", "tap", a second instruction joined to it.
 */
export const EFFECT_DESTROY_EACH_CREATURE_NOT_CHOSEN = defineRule<Clauses>({
  id: DESTROY_ID,
  family: 'effect',
  leading: ['destroy'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 701.8a (Destroy)'],
  examples: [
    'destroy each creature not chosen this way',
    'Destroy each creature not chosen this way',
  ],
  rejects: [
    'destroy each permanent not chosen this way',
    'destroy target creature not chosen this way',
    'destroy each creature you control not chosen this way',
    'destroy all creatures not chosen this way',
    'destroy each creature chosen this way',
    'destroy each creature not chosen',
    'destroy each creature not chosen this way and draw a card',
  ],
  parse: single(DESTROY_ID, pattern(/destroy each creature not chosen this way(?=\.|$)/iu), () => ({
    verb: 'destroyNotChosen',
    args: {},
  })),
});

export const DIFFERENT_POWERS_EFFECT_RULES = [
  EFFECT_CHOOSE_CREATURES_DIFFERENT_POWERS,
  EFFECT_FOR_EACH_DIFFERENT_POWER_CHOOSE,
  EFFECT_DESTROY_EACH_CREATURE_NOT_CHOSEN,
].map(quietly);
