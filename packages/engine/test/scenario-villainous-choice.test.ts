// "Faces a villainous choice" (CR 701.55): the facing player picks one of the two options and it is performed before the next player chooses.
// Pins: CR 701.55a (choose, then perform), 701.55b (an impossible option may be chosen), 701.55c (an additional time), 701.55d (several players in APNAP order).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-villainous.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RITE = 'SYNTHETIC Villain Rite';
const TWICE = 'SYNTHETIC Twice Villain';
const BEARS = 'Grizzly Bears';
const SACRIFICE = 'sacrifice a creature';
const DALEK = 'let them create a Dalek';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const board = (extra: (b: ReturnType<typeof scenario>) => void = () => {}) => {
  const b = scenario({ seats: 3 });
  b.seat(0)
    .library(...FILLER)
    .hand(RITE)
    .battlefield('Swamp', 'Swamp');
  b.seat(1)
    .library(...FILLER)
    .battlefield(BEARS);
  b.seat(2).library(...FILLER);
  extra(b);
  return b.at('precombatMain').build();
};

const daleks = (g: ReturnType<typeof board>) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.token?.characteristics.name === 'Dalek')
    .length;

describe('the cards are valid', () => {
  test.each([RITE, TWICE])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('each opponent faces a villainous choice (CR 701.55d)', () => {
  test('one at a time, in turn order, the option performed before the next player chooses', () => {
    const g = board();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 1);
    expect(g.state.pending).toMatchObject({
      purpose: 'villainousChoice',
      options: [SACRIFICE, DALEK],
    });
    g.act(1).chooseOption(SACRIFICE);
    g.expect.pending('chooseOption', 2);
    expect(g.state.battlefield.some((id) => g.state.objects[id]?.card !== null)).toBe(true);
    g.expect.zone(BEARS, 'graveyard');
    g.act(2).chooseOption(DALEK);
    expect(daleks(g)).toBe(1);
    g.expect.pending('priority', 0);
  });

  test('a player may choose an option they cannot perform (CR 701.55b)', () => {
    const g = board();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(1).chooseOption(DALEK);
    g.act(2).chooseOption(SACRIFICE);
    expect(daleks(g)).toBe(1);
    g.expect.zone(BEARS, 'battlefield');
    g.expect.pending('priority', 0);
  });

  test('an opponent of the source faces it an additional time (CR 701.55c)', () => {
    const g = board((b) => {
      b.seat(0).battlefield(TWICE);
    });
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(1).chooseOption(DALEK);
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(SACRIFICE);
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(DALEK);
    g.act(2).chooseOption(DALEK);
    expect(daleks(g)).toBe(3);
    g.expect.zone(BEARS, 'graveyard');
  });

  test("a source controlled by the facing player's own team adds nothing", () => {
    const g = board((b) => {
      b.seat(1).battlefield(TWICE);
    });
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.act(1).chooseOption(DALEK);
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(DALEK);
    // Seat 1 controls the source, so only seat 2 (an opponent of it) faces the choice twice.
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(DALEK);
    expect(daleks(g)).toBe(3);
  });
});
