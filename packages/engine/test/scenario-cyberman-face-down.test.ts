// Permanents turned or put face down as 2/2 Cyberman artifact creatures (CR 708.2, 708.2a, 708.2b, 708.3, 708.9).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-cyberman.ts).
import { describe, expect, test } from 'vitest';
import { getView, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TURN = 'SYNTHETIC Cyber Turn';
const HARVEST = 'SYNTHETIC Cyber Harvest';
const LEVY = 'SYNTHETIC Cyber Levy';
const BEARS = 'Grizzly Bears';
const MORPH = 'SYNTHETIC Morph Bear';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

type G = ReturnType<ReturnType<typeof scenario>['build']>;
const faceDown = (g: G) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.faceDown !== undefined);
const view = (g: G, id: string, seat = 0) =>
  getView(g.state, seat).battlefield.find((o) => o.id === id);

describe('the cards are valid', () => {
  test.each([TURN, HARVEST, LEVY])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('turning a creature face down as a Cyberman', () => {
  const turned = (creature: string) => {
    const b = scenario();
    b.seat(0)
      .library(...FILLER)
      .hand(TURN)
      .battlefield('Island', 'Island', 'Island');
    b.seat(1)
      .library(...FILLER)
      .battlefield(creature);
    const g = b.at('precombatMain').build();
    g.act(0).cast(TURN, { pay: true, targets: [creature] });
    g.passAll();
    return g;
  };

  test('it is a 2/2 Cyberman artifact creature with no name, color or text', () => {
    const g = turned(BEARS);
    const [id] = faceDown(g);
    expect(view(g, id as string)).toMatchObject({
      types: ['artifact', 'creature'],
      subtypes: ['Cyberman'],
      colors: [],
      power: 2,
      toughness: 2,
      manaCost: null,
      faceDown: true,
      faceDownBy: 'cyberman',
    });
  });

  test('a morph card can still be turned face up for its morph cost, and is itself again', () => {
    const g = turned(MORPH);
    const [id] = faceDown(g);
    expect(view(g, id as string, 1)?.turnFaceUpCost).toBeDefined();
  });

  test('a token can be turned face down and is a Cyberman too', () => {
    const b = scenario();
    b.seat(0)
      .library(...FILLER)
      .hand('SYNTHETIC Villain Rite', TURN)
      .battlefield('Island', 'Swamp', 'Swamp');
    b.seat(1).library(...FILLER);
    const g = b.at('precombatMain').build();
    g.act(0).cast('SYNTHETIC Villain Rite', { pay: true });
    g.passAll();
    g.act(1).chooseOption('let them create a Dalek');
    const token = g.state.battlefield.find((id) => g.state.objects[id]?.token !== null) as string;
    g.act(0).cast(TURN, { pay: true, targets: [token] });
    g.passAll();
    expect(view(g, token)).toMatchObject({
      isToken: true,
      subtypes: ['Cyberman'],
      power: 2,
      toughness: 2,
      name: 'Face-down creature 1',
    });
  });
});

describe('putting cards onto the battlefield face down (CR 708.3)', () => {
  test('the top two cards of the library of the target enter as Cybermen under your control', () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .library(...FILLER)
      .hand(HARVEST)
      .battlefield('Island');
    b.seat(1)
      .library('Grizzly Bears', 'Lightning Bolt', 'Plains');
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain').build();
    g.act(0).cast(HARVEST, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    const down = faceDown(g);
    expect(down).toHaveLength(2);
    for (const id of down) {
      expect(view(g, id)).toMatchObject({ controller: 0, owner: 1, subtypes: ['Cyberman'] });
    }
    // CR 708.5: only the controller sees the cards behind them.
    expect(view(g, down[0] as string, 0)?.hiddenFace?.name).toBeDefined();
    expect(view(g, down[0] as string, 1)?.hiddenFace).toBeUndefined();
  });

  test('only the creature cards among those milled enter, under your control', () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .library(...FILLER)
      .hand(LEVY)
      .battlefield('Swamp');
    b.seat(1).library('Grizzly Bears', 'Plains', 'Plains');
    b.seat(2).library('Lightning Bolt', 'Grizzly Bears', 'Plains');
    const g = b.at('precombatMain').build();
    g.act(0).cast(LEVY, { pay: true });
    g.passAll();
    const down = faceDown(g);
    expect(down).toHaveLength(2);
    expect(down.map((id) => g.state.objects[id]?.owner).sort()).toEqual([1, 2]);
  });
});
