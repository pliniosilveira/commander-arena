/**
 * SYNTHETIC cards for Jump-start (CR 702.133a) and Plot (CR 702.170), the keywords of Radical Idea, Lock and Load and Pyretic Charge (the Quick Draw deck, issue 121). Names start with "SYNTHETIC "; oracleId is null. The text describes what
 * the AST does; it is not Oracle text, and none of these is the definition of a real card (the real one is read from the golden corpus by the grammar and has the same ability).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_JUMP_START_LIST: readonly CardDefinition[] = [
  // "{1}{U} instant. Draw a card. Jump-start."
  singleFace({
    name: 'SYNTHETIC Jump Draw',
    manaCost: ['1', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card. Jump-start.',
    abilities: [{ kind: 'keyword', keyword: { kind: 'jumpStart' } }],
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  }),
  // "{X}{U} sorcery. You gain X life. Jump-start."
  singleFace({
    name: 'SYNTHETIC Jump X Drain',
    manaCost: ['X', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'You gain X life. Jump-start.',
    abilities: [{ kind: 'keyword', keyword: { kind: 'jumpStart' } }],
    spell: {
      x: true,
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'x' } },
    },
  }),
  // "Draw a card. Plot {1}{U}" ({2}{U} sorcery).
  singleFace({
    name: 'SYNTHETIC Plot Draw',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card. Plot {1}{U}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'plot', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] } },
    ],
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  }),
  // "You gain 2 life. Plot {U}" ({1}{U} instant: a plotted instant is still cast only in its owner's main phase).
  singleFace({
    name: 'SYNTHETIC Plot Gain',
    manaCost: ['1', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'You gain 2 life. Plot {U}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'plot', cost: [{ kind: 'mana', symbols: ['U'] }] } },
    ],
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 } },
  }),
  // "Draw a card, then draw a card for each other instant and sorcery spell you've cast this turn." (Lock and Load without its plot ability.)
  singleFace({
    name: 'SYNTHETIC Lock Load',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "Draw a card, then draw a card for each other instant and sorcery spell you've cast this turn.",
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: { kind: 'you' }, count: 1 },
          {
            kind: 'draw',
            player: { kind: 'you' },
            count: {
              kind: 'spellsCastThisTurn',
              ofTypes: ['instant', 'sorcery'],
              otherThanThis: true,
            },
          },
        ],
      },
    },
  }),
  // "You may look at the top card of your library any time. The top card of your library has plot. The plot cost is equal to its mana cost. You may plot nonland cards from the top
  // of your library." ({1}{U}{U} 1/1 creature: the plot abilities of Fblthp, Lost on the Range, CR 702.170a, 702.170f.)
  singleFace({
    name: 'SYNTHETIC Plot Top',
    manaCost: ['1', 'U', 'U'],
    types: ['creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText:
      'You may look at the top card of your library any time. The top card of your library has plot. The plot cost is equal to its mana cost. You may plot nonland cards from the top of your library.',
    abilities: [
      { kind: 'static', static: { kind: 'lookAtTopOfLibrary' } },
      { kind: 'static', static: { kind: 'topCardHasPlotOfManaCost' } },
      { kind: 'static', static: { kind: 'plotFromTopOfLibrary' } },
    ],
  }),
  // "The top card of your library has plot. The plot cost is equal to its mana cost." alone ({1}{U} 1/1 creature): nothing lets that plot work in the library.
  singleFace({
    name: 'SYNTHETIC Plot Top Grant',
    manaCost: ['1', 'U'],
    types: ['creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: 'The top card of your library has plot. The plot cost is equal to its mana cost.',
    abilities: [{ kind: 'static', static: { kind: 'topCardHasPlotOfManaCost' } }],
  }),
  // "You may plot nonland cards from the top of your library." alone ({1}{U} 1/1 creature): only a card with plot of its own can be plotted from there.
  singleFace({
    name: 'SYNTHETIC Plot From Top',
    manaCost: ['1', 'U'],
    types: ['creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: 'You may plot nonland cards from the top of your library.',
    abilities: [{ kind: 'static', static: { kind: 'plotFromTopOfLibrary' } }],
  }),
  // "Draw a card." with no mana cost (a sorcery card with no mana symbols, CR 202.1b): a plot cost equal to its mana cost is unpayable (CR 118.6).
  singleFace({
    name: 'SYNTHETIC Plot No Cost',
    manaCost: null,
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card.',
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  }),
  // "Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand." ({3}{G}{U} sorcery:
  // Make Your Own Luck's effect, CR 702.170c-d.)
  singleFace({
    name: 'SYNTHETIC Look Plot',
    manaCost: ['3', 'G', 'U'],
    types: ['sorcery'],
    colors: ['G', 'U'],
    colorIdentity: ['G', 'U'],
    oracleText:
      'Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'lookAtTop',
            count: 3,
            take: { filter: { notTypes: ['land'] }, max: 1, to: 'exile' },
            rest: 'hand',
          },
          { kind: 'becomePlotted', objects: { kind: 'moved' } },
        ],
      },
    },
  }),
];
