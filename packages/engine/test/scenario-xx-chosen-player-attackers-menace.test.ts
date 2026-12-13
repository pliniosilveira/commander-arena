// Triarch Stalker: "At the beginning of combat on your turn, choose an opponent. Creatures attacking the last chosen player have menace."
// Pins: CR 608.2d, 607.2d (the permanent keeps the player it chose, the last choice replaces the earlier), CR 508.1b (a creature attacks a player), CR 702.111 (Menace). SYNTHETIC card.
import { describe, expect, test } from 'vitest';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const STALKER = 'SYNTHETIC Chooser';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const chooser = singleFaceCard({
  name: STALKER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'SYNTHETIC: at the beginning of combat on your turn, choose an opponent. Creatures attacking the last chosen player have menace.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      effect: { kind: 'choosePlayer', among: 'opponent', remember: true },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { zone: 'battlefield', types: ['creature'], attackingChosenPlayer: true },
        },
        keyword: { kind: 'menace' },
      },
    },
  ],
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .seat(0)
    .define(chooser)
    .library(...LIBRARY)
    .battlefield(BEARS, STALKER);
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...LIBRARY);
  return b.at('precombatMain').build();
}

const hasMenace = (g: ReturnType<typeof game>) =>
  derive(g.state, g.object(g.id(BEARS))).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'menace',
  );

describe('the permanent keeps the opponent it chose and gives menace to creatures attacking them', () => {
  test('with three seats the chosen opponent gets menace attackers, the other does not', () => {
    const g = game(3);
    g.advanceTo('beginningOfCombat', { attack: false });
    g.passAll();
    g.act(0).chooseOption('seat:2');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    expect(hasMenace(g)).toBe(true);
  });

  test('a creature attacking another opponent has no menace', () => {
    const g = game(3);
    g.advanceTo('beginningOfCombat', { attack: false });
    g.passAll();
    g.act(0).chooseOption('seat:2');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    expect(hasMenace(g)).toBe(false);
  });

  test('with one opponent the choice is made without a question', () => {
    const g = game(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    expect(hasMenace(g)).toBe(true);
  });
});
