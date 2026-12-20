/**
 * SYNTHETIC CARDS FOR "ADDITIONAL BEGINNING PHASE". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of D-356 to D-1139 (group 7 of the Hashaton deck): the effect `extraBeginningPhase` that adds a whole beginning phase (untap, upkeep and
 * draw steps) directly after the postcombat main phase it is said in (CR 500.8, 500.10). Names start with "SYNTHETIC "; oracleId is null. The text describes what the
 * AST does; it is not Oracle text, and none of these is the definition of a real card (the real card, Sphinx of the Second Sun, is read from its Oracle text by
 * the grammar in the tests of the cards package).
 *
 * The Obeka deck (issue 1130) adds the additional upkeep steps (`extraBeginningPhase` with `upkeepOnly`, CR 500.10): a beginning phase whose untap and draw steps are skipped.
 * The real card, Obeka, Splitter of Seconds, is read by the grammar in the tests of the cards package.
 */
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

export const SYNTHETIC_HASHATON_G7_LIST: readonly CardDefinition[] = [
  // "Flying. At the beginning of each of your postcombat main phases, there is an additional beginning phase after this phase." (cheap, so a scenario can cast it)
  singleFace({
    name: 'SYNTHETIC Second Sun Sphinx',
    manaCost: ['2', 'U'],
    types: ['creature'],
    subtypes: ['Sphinx'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText:
      'Flying\nAt the beginning of each of your postcombat main phases, there is an additional beginning phase after this phase.',
    abilities: [
      kw('flying'),
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'main2', whose: 'you' },
        effect: { kind: 'extraBeginningPhase' },
      },
    ],
  }),
  // "Whenever this creature deals combat damage to a player, you get an additional upkeep step after this phase. After this phase, there is an additional combat phase."
  singleFace({
    name: 'SYNTHETIC Splitter Ogre',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Ogre'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'Whenever this creature deals combat damage to a player, you get an additional upkeep step after this phase. After this phase, there is an additional combat phase.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
        effect: {
          kind: 'sequence',
          effects: [{ kind: 'extraBeginningPhase', upkeepOnly: true }, { kind: 'extraCombat' }],
        },
      },
    ],
  }),
  // "Whenever a creature deals combat damage to a player, you get two additional upkeep steps after this phase." (CR 500.10a: nothing in a turn that is not yours)
  singleFace({
    name: 'SYNTHETIC Upkeep Witness',
    manaCost: ['1', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Whenever a creature deals combat damage to a player, you get two additional upkeep steps after this phase.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { types: ['creature'] }, to: 'player' },
        effect: { kind: 'extraBeginningPhase', upkeepOnly: true, count: 2 },
      },
    ],
  }),
];
