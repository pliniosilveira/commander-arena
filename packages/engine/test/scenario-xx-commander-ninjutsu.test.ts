// Commander ninjutsu {U}{B} (Yuriko, the Tiger's Shadow; `keyword` `ninjutsu` with `commander`, expanded in `rules/derive-keywords.ts`): ninjutsu that also functions while the card is
// in the command zone. Pins: CR 702.49d (Commander ninjutsu: the ability functions from the hand or the command zone), CR 702.49a (Ninjutsu), CR 702.49c (the creature enters attacking
// what the returned creature attacked), CR 903.8 (commander tax counts casts only: activating the ability is no cast, as Yuriko's ruling of 2020-11-10 says).
// The Ninja commander is SYNTHETIC; the other cards are real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const NINJA = 'SYNTHETIC Commander Ninja';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 20 }, () => 'Island');

const NINJA_CARD = singleFace({
  name: NINJA,
  manaCost: ['1', 'U', 'B'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human', 'Ninja'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  power: 1,
  toughness: 3,
  oracleText: 'Commander ninjutsu {U}{B}',
  abilities: [
    {
      kind: 'keyword',
      keyword: {
        kind: 'ninjutsu',
        cost: [{ kind: 'mana', symbols: ['U', 'B'] }],
        commander: true,
      },
    },
  ],
});

/** Seat 0 active with Grizzly Bears and Raging Goblin, the Ninja in the command zone (or the hand) and an Island and a Swamp; three seats. */
function game(where: 'command' | 'hand') {
  const b = scenario({ seats: 3 }).define(NINJA_CARD).seat(0);
  if (where === 'command') b.commander(NINJA);
  else b.hand(NINJA, { commander: true });
  return b
    .battlefield(BEARS, GOBLIN, 'Island', 'Swamp')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

const activates = (g: ReturnType<typeof game>) =>
  getLegalActions(g.state, 0).filter((a) => a.kind === 'activate');

describe('the keyword', () => {
  test('the card is valid and its expansion works from the hand and the command zone', () => {
    expect(validateCard(NINJA_CARD)).toEqual([]);
    const g = game('command');
    const abilities = derive(g.state, g.object({ name: NINJA, seat: 0 })).abilities;
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'activated',
        functionsIn: 'hand',
        alsoFunctionsIn: 'command',
        ninjutsu: true,
      }),
    );
  });

  test('a card cannot write the engine-only alsoFunctionsIn or ninjutsu flags', () => {
    const card = singleFace({
      name: 'SYNTHETIC Forged Commander Ninjutsu',
      manaCost: ['U'],
      types: ['creature'],
      colors: ['U'],
      colorIdentity: ['U'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'activated',
          cost: [{ kind: 'mana', symbols: ['U'] }],
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          functionsIn: 'hand',
          alsoFunctionsIn: 'command',
          ninjutsu: true,
        },
      ],
    });
    const messages = validateCard(card).map((i) => i.message);
    expect(messages).toContain('alsoFunctionsIn is written by the engine for commander ninjutsu');
    expect(messages).toContain('ninjutsu is written by the engine for the Ninjutsu keyword');
  });
});

describe('from the command zone (CR 702.49d)', () => {
  test('not offered before blockers are declared', () => {
    const g = game('command');
    expect(activates(g)).toHaveLength(0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    expect(activates(g)).toHaveLength(0);
  });

  test('offered once an attacker is unblocked, and the commander enters tapped and attacking what the returned creature attacked', () => {
    const g = game('command');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GOBLIN, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    expect(activates(g).map((a) => a.kind === 'activate' && a.object)).toEqual([g.id(NINJA)]);
    g.act(0).activate({ name: NINJA, zone: 'command' }, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.passAll();
    g.expect.zone(NINJA, 'battlefield', { seat: 0 });
    g.expect.tapped(NINJA, true);
    g.expect.combat({
      targets: [
        { attacker: GOBLIN, target: { player: 1 } },
        { attacker: NINJA, target: { player: 2 } },
      ],
    });
    // CR 903.8: the commander was not cast, so its tax did not go up.
    expect(Object.values(g.state.commanderCasts).filter((n) => n > 0)).toEqual([]);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 39);
    g.expect.life(1, 39);
    g.expect.invariants();
  });
});

describe('from the hand (CR 702.49d)', () => {
  test('the commander in its owner’s hand uses the ability too', () => {
    const g = game('hand');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(0).activate(NINJA, { pay: true });
    g.passAll();
    g.expect.zone(NINJA, 'battlefield', { seat: 0 });
    g.expect.combat({ targets: [{ attacker: NINJA, target: { player: 1 } }] });
  });
});
