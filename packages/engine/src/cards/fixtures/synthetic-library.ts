/**
 * SYNTHETIC LIBRARY-ARRANGING CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of scry (CR 701.22), surveil (CR 701.25), "look at the top N cards, then
 * put them back in any order" and "put N cards from your hand on top of your library in any
 * order" (D-091). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST
 * does; it is not Oracle text and none of these is a copy of a real card's definition.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const THIS = { kind: 'this' } as const;

const spell = (
  name: string,
  oracleText: string,
  cost: readonly string[],
  color: 'U' | 'B',
  effect: Effect,
  types: readonly ('instant' | 'sorcery')[] = ['instant'],
): CardDefinition =>
  singleFace({
    name,
    manaCost: cost,
    types,
    colors: [color],
    colorIdentity: [color],
    oracleText,
    spell: { effect },
  });

export const SYNTHETIC_LIBRARY_LIST: readonly CardDefinition[] = [
  spell('SYNTHETIC Scry Two', 'Scry 2.', ['U'], 'U', { kind: 'scry', count: 2 }),
  spell('SYNTHETIC Scry Three', 'Scry 3.', ['1', 'U'], 'U', { kind: 'scry', count: 3 }),
  spell('SYNTHETIC Scry Five', 'Scry 5.', ['2', 'U'], 'U', { kind: 'scry', count: 5 }),
  spell('SYNTHETIC Scry Zero', 'Scry 0.', ['U'], 'U', { kind: 'scry', count: 0 }),
  // The player is written out: the same as leaving it out.
  spell('SYNTHETIC Scry One You', 'You scry 1.', ['U'], 'U', {
    kind: 'scry',
    player: YOU,
    count: 1,
  }),
  spell('SYNTHETIC Surveil Two', 'Surveil 2.', ['B'], 'B', { kind: 'surveil', count: 2 }),
  spell('SYNTHETIC Surveil Three', 'Surveil 3.', ['1', 'B'], 'B', { kind: 'surveil', count: 3 }),
  spell('SYNTHETIC Surveil Zero', 'Surveil 0.', ['B'], 'B', { kind: 'surveil', count: 0 }),
  spell(
    'SYNTHETIC Reorder Three',
    'Look at the top three cards of your library, then put them back in any order.',
    ['U'],
    'U',
    { kind: 'lookAndReorder', count: 3 },
  ),
  spell(
    'SYNTHETIC Reorder One',
    'Look at the top card of your library, then put it back.',
    ['U'],
    'U',
    { kind: 'lookAndReorder', count: 1 },
  ),
  // D-324 (CR 401.4): look at the top cards, put some into the hand unrevealed, the rest on the bottom in an order the owner chooses.
  spell(
    'SYNTHETIC Stock Up Like',
    'Look at the top five cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.',
    ['2', 'U'],
    'U',
    {
      kind: 'lookAtTop',
      count: 5,
      take: { filter: {}, max: 2, min: 2, hidden: true },
      rest: 'bottomChosen',
    },
    ['sorcery'],
  ),
  // CR 401.2, 401.4 (Cream of the Crop shape): one of the cards looked at stays on top unrevealed, the rest go on the bottom in an order the owner chooses.
  spell(
    'SYNTHETIC Top One Like',
    'Look at the top three cards of your library. Put one of them on top of your library and the rest on the bottom of your library in any order.',
    ['2', 'U'],
    'U',
    {
      kind: 'lookAtTop',
      count: 3,
      take: { filter: {}, max: 1, min: 1, hidden: true, to: 'top' },
      rest: 'bottomChosen',
    },
    ['sorcery'],
  ),
  // CR 701.20a, 608.2c (Cavalier of Thorns shape): reveal the top five, a land card from among them must go onto the battlefield, the rest into the graveyard.
  spell(
    'SYNTHETIC Reveal One Land Like',
    'Reveal the top five cards of your library. Put a land card from among them onto the battlefield and the rest into your graveyard.',
    ['2', 'U'],
    'U',
    {
      kind: 'lookAtTop',
      count: 5,
      revealAll: true,
      take: { filter: { types: ['land'] }, max: 1, min: 1, to: 'battlefield' },
      rest: 'graveyard',
    },
    ['sorcery'],
  ),
  spell(
    'SYNTHETIC Stock Up Three',
    'Look at the top three cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.',
    ['2', 'U'],
    'U',
    {
      kind: 'lookAtTop',
      count: 3,
      take: { filter: {}, max: 2, min: 2, hidden: true },
      rest: 'bottomChosen',
    },
    ['sorcery'],
  ),
  // The shape of Brainstorm: draw three, then put two cards from your hand on top in any order.
  spell(
    'SYNTHETIC Brainstorm Like',
    'Draw three cards, then put two cards from your hand on top of your library in any order.',
    ['U'],
    'U',
    {
      kind: 'sequence',
      effects: [
        { kind: 'draw', player: YOU, count: 3 },
        { kind: 'putFromHandOnTop', count: 2 },
      ],
    },
  ),
  spell('SYNTHETIC Put Back One', 'Put a card from your hand on top of your library.', ['U'], 'U', {
    kind: 'putFromHandOnTop',
    count: 1,
  }),
  spell(
    'SYNTHETIC Put Back Two',
    'Put two cards from your hand on top of your library in any order.',
    ['U'],
    'U',
    { kind: 'putFromHandOnTop', count: 2 },
  ),
  // The shape of Stillness in Motion's second half: put cards from your graveyard on top of your library in any order.
  spell(
    'SYNTHETIC Rebuild Two',
    'Put two cards from your graveyard on top of your library in any order.',
    ['U'],
    'U',
    { kind: 'putFromGraveyardOnTop', count: 2 },
  ),
  // Scry as a triggered ability, and as a sequence with a draw.
  singleFace({
    name: 'SYNTHETIC Seer Of The Door',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 2,
    oracleText: 'When this creature enters, scry 2.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: THIS },
        effect: { kind: 'scry', count: 2 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Grave Watcher',
    manaCost: ['1', 'B'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 2,
    toughness: 1,
    oracleText: 'When this creature enters, surveil 2.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: THIS },
        effect: { kind: 'surveil', count: 2 },
      },
    ],
  }),
];
