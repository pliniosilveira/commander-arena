/**
 * Effect rules of Berserker's Frenzy (CR 509.1, 509.1c, 706.3; the rows of its d20 table): "Choose any number of creatures." (its "They block this turn if able." is
 * `effect.restrict-those`, which reads the creatures chosen) and "You choose which creatures block this turn and how those creatures block." and, from Master Warcraft, "You choose which creatures attack this turn."
 */
import { pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const CHOOSE_ID = 'effect.choose-any-number-of-creatures';

/**
 * `effect.choose-any-number-of-creatures`: "choose any number of creatures" (CR 608.2d: as the instruction is carried out the controller chooses none, some or all of the creatures on the
 * battlefield, whoever controls them). The engine's `chooseObjects` of creatures, any number; the creatures are the group "they" of the sentence after it names (`lower.choose-any-creatures`).
 * Not read: another kind of permanent, "target", another number, "you control", a second instruction joined to it.
 */
export const EFFECT_CHOOSE_ANY_NUMBER_OF_CREATURES = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 509.1c (Declare Blockers Step)'],
  examples: ['choose any number of creatures', 'Choose any number of creatures'],
  rejects: [
    'choose any number of creatures and draw a card',
    'choose any number of creatures you control',
    'choose any number of permanents',
    'choose any number of target creatures',
    'choose up to two creatures',
    'choose a creature',
    'any number of creatures',
    'choose any number of creature',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/choose any number of creatures(?=\.|$)/iu))(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    // The creatures are the group "they" of the next sentence names (the binding pass numbers the noun).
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
      value: [makeClause(CHOOSE_ID, 'chooseAnyCreatures', { objects: noun }, span)],
      pos: r.pos,
    };
  },
});

const CONTROL_ID = 'effect.you-choose-blocks';

/**
 * `effect.you-choose-blocks`: "you choose which creatures block this turn and how those creatures block" (Berserker's Frenzy; CR 509.1, 509.1a: the defending player declares blockers; an
 * effect gives that choice to another player for the turn). The engine's `controlBlocks`: the controller of the effect answers the declare blockers decision of every defending player this
 * turn. Not read: another player ("target opponent chooses"), another duration, "which creatures attack", a second instruction joined to it.
 */
export const EFFECT_YOU_CHOOSE_BLOCKS = defineRule<Clauses>({
  id: CONTROL_ID,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 509.1 (Declare Blockers Step)', 'CR 509.1a (Declare Blockers Step)'],
  examples: [
    'you choose which creatures block this turn and how those creatures block',
    'You choose which creatures block this turn and how those creatures block',
    // Odric, Master Tactician: the same for this combat only.
    'you choose which creatures block this combat and how those creatures block',
  ],
  rejects: [
    'you choose which creatures block this turn',
    'you choose which creatures attack this turn and how those creatures attack',
    'you choose which creatures block this turn and how those creatures block and draw a card',
    'target opponent chooses which creatures block this turn and how those creatures block',
    'you choose which creatures block and how those creatures block',
  ],
  parse: single(
    CONTROL_ID,
    pattern(
      /you choose which creatures block this (?:turn|combat) and how those creatures block(?=\.|$)/iu,
    ),
    (m) => ({
      verb: /this combat/iu.test(m[0]) ? 'controlBlocksCombat' : 'controlBlocks',
      args: {},
    }),
  ),
});

const ATTACKS_ID = 'effect.you-choose-attackers';

/**
 * `effect.you-choose-attackers`: "you choose which creatures attack this turn" (Master Warcraft; CR 508.1, 508.1a: the active player declares attackers; an effect gives that choice to another
 * player for the turn). The engine's `controlAttacks`: the controller of the effect answers the declare attackers decision of the active player this turn (the active player then says what each
 * chosen creature attacks). Not read: another duration ("this combat"), another player ("target opponent chooses"), "and how those creatures attack", a second instruction joined to it.
 */
export const EFFECT_YOU_CHOOSE_ATTACKERS = defineRule<Clauses>({
  id: ATTACKS_ID,
  family: 'effect',
  leading: ['you'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 508.1a (Declare Attackers Step)'],
  examples: [
    'you choose which creatures attack this turn',
    'You choose which creatures attack this turn',
  ],
  rejects: [
    'you choose which creatures attack this combat',
    'you choose which creatures attack this turn and how those creatures attack',
    'you choose which creatures attack',
    'target opponent chooses which creatures attack this turn',
    'you choose which creatures attack this turn and draw a card',
    'you choose which creatures block this turn',
    'you choose which creatures attacks this turn',
  ],
  parse: single(
    ATTACKS_ID,
    pattern(/you choose which creatures attack this turn(?=\.|$)/iu),
    () => ({ verb: 'controlAttacks', args: {} }),
  ),
});

export const BERSERKER_EFFECT_RULES = [
  EFFECT_CHOOSE_ANY_NUMBER_OF_CREATURES,
  EFFECT_YOU_CHOOSE_BLOCKS,
  EFFECT_YOU_CHOOSE_ATTACKERS,
].map(quietly);
