// Dragon Whelp's shape (CR 602.2, 603.7c, 608.2c): an ability that counts its activations this turn and, from the fourth, sacrifices the source at the next end step.
// Rulings (2022-09-09, 2022-12-08): the first three activations do nothing more; each later one makes its own delayed ability; activated during the end step, the sacrifice
// waits for the next turn's end step. All cards are SYNTHETIC (src/cards/fixtures/synthetic-heavenly-b.ts).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const WHELP = 'SYNTHETIC Overheating Whelp';

function table(mountains = 6) {
  return scenario({ seats: 3 })
    .seat(0)
    .battlefield(WHELP, ...Array.from({ length: mountains }, () => 'Mountain'))
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(2)
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .build();
}

const breathe = (g: ReturnType<typeof table>, times: number) => {
  for (let i = 0; i < times; i += 1) {
    g.act(0).activate(WHELP).pay();
    g.passAll();
  }
};

describe('activated four or more times this turn', () => {
  test('three activations only pump: the permanent survives the turn', () => {
    const g = table();
    breathe(g, 3);
    g.expect.pt(WHELP, 5, 3);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
  });

  test('the fourth activation sacrifices it at the next end step', () => {
    const g = table();
    breathe(g, 4);
    g.expect.pt(WHELP, 6, 3);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'graveyard');
  });

  test('activations count as they are made, not as they resolve: four held on the stack', () => {
    const g = table();
    for (let i = 0; i < 4; i += 1) g.act(0).activate(WHELP).pay();
    g.passAll();
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'graveyard');
  });
});

describe('activated four or more times this turn: timing and identity', () => {
  test('activated during the end step, the sacrifice waits for the next turn’s end step', () => {
    const g = table();
    g.advanceTo('end');
    breathe(g, 4);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(WHELP, 'graveyard');
  });

  test('the count is of this turn only', () => {
    const g = table();
    breathe(g, 3);
    do g.advanceTo('precombatMain', { turn: 'next' });
    while (g.state.turn.activeSeat !== 0);
    breathe(g, 1);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
  });
});

describe('each player other than target player creates a token (CR 102.1, 115.1)', () => {
  const GIFT = 'SYNTHETIC Gift of Wings';
  const gift = () => scenario({ seats: 4 }).seat(0).hand(GIFT).battlefield('Mountain').build();
  const wyrmsOf = (g: ReturnType<typeof gift>) =>
    Object.values(g.state.objects)
      .filter((o) => o.zone === 'battlefield' && o.token !== null)
      .map((o) => o.controller)
      .sort();

  test('every other player gets one, the target none', () => {
    const g = gift();
    g.act(0)
      .cast(GIFT, { targets: [{ player: 2 }] })
      .pay();
    g.passAll();
    expect(wyrmsOf(g)).toEqual([0, 1, 3]);
  });

  test('targeting yourself gives each opponent one', () => {
    const g = gift();
    g.act(0)
      .cast(GIFT, { targets: [{ player: 0 }] })
      .pay();
    g.passAll();
    expect(wyrmsOf(g)).toEqual([1, 2, 3]);
  });

  test('if the target is illegal as it resolves, nobody gets a token', () => {
    const g = gift();
    g.act(0)
      .cast(GIFT, { targets: [{ player: 2 }] })
      .pay();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).concede();
    g.passAll();
    expect(wyrmsOf(g)).toEqual([]);
  });
});

describe('each opponent sacrifices a creature for each card discarded this way (CR 101.4, 701.21a)', () => {
  const FIEND = 'SYNTHETIC Toll Fiend';
  const table = (hand: number) =>
    scenario({ seats: 4 })
      .seat(0)
      .hand(FIEND, ...Array.from({ length: hand }, () => 'Island'))
      .battlefield('Swamp')
      .seat(1)
      .battlefield('Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears')
      .seat(2)
      .battlefield('Grizzly Bears')
      .seat(3)
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .build();
  const resolveFiend = (g: ReturnType<typeof table>) => {
    g.act(0).cast(FIEND).pay();
    g.passAll();
    g.passAll();
  };
  const bears = (g: ReturnType<typeof table>, seat: number) =>
    Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.controller === seat && o.card !== null,
    ).length;

  test('each opponent chooses in turn order, then all are sacrificed at once', () => {
    const g = table(2);
    resolveFiend(g);
    g.expect.handSize(0, 0);
    // Seat 1 has more creatures than the number: it chooses. Nothing is sacrificed yet.
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 1, min: 2, max: 2 });
    expect(bears(g, 1)).toBe(3);
    g.act(1).choosePermanents(
      { name: 'Grizzly Bears', seat: 1, nth: 0 },
      { name: 'Grizzly Bears', seat: 1, nth: 1 },
    );
    // Seats 2 and 3 have no more creatures than the number: all of theirs go.
    expect(bears(g, 1)).toBe(1);
    expect(bears(g, 2)).toBe(0);
    expect(bears(g, 3)).toBe(0);
  });

  test('an empty hand sacrifices nothing', () => {
    const g = table(0);
    resolveFiend(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect([bears(g, 1), bears(g, 2), bears(g, 3)]).toEqual([3, 1, 2]);
  });
});

describe('join forces in a triggered ability: +X/+0 with the total paid (CR 608.2c)', () => {
  const FLAME = 'SYNTHETIC Pooled Flame';

  test('every player, from the controller in turn order, pays and the creature gets the total', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(FLAME, 'Mountain')
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .battlefield('Mountain')
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(FLAME, { player: 1 });
    g.passAll();
    for (const [seat, amount] of [
      [0, 1],
      [1, 2],
      [2, 1],
    ] as const) {
      expect(g.state.pending).toMatchObject({ kind: 'chooseX', seat, sharedBy: 0 });
      g.act(seat).chooseX(amount);
      g.act(seat).payAuto();
    }
    g.expect.pt(FLAME, 9, 5);
  });
});

describe('each player chooses as it enters, and the bonus follows each choice (CR 101.4, 614.12a, 607.2d)', () => {
  const HERALD = 'SYNTHETIC Herald of Two Banners';
  const BEARS = 'Grizzly Bears';
  const table = () =>
    scenario({ seats: 3 })
      .seat(0)
      .hand(HERALD, HERALD)
      .battlefield('Plains', 'Plains', BEARS)
      .seat(1)
      .battlefield(BEARS)
      .seat(2)
      .battlefield(BEARS)
      .build();
  const answer = (g: ReturnType<typeof table>, choices: readonly string[]) => {
    for (const [seat, option] of choices.entries()) {
      expect(g.state.pending).toMatchObject({
        kind: 'chooseOption',
        purpose: 'eachPlayerOption',
        seat,
        options: ['red', 'blue'],
      });
      g.act(seat as 0 | 1 | 2).chooseOption(option);
    }
  };
  const bear = (seat: 0 | 1 | 2) => ({ name: BEARS, seat });

  test('the active player chooses first, then the others; the bonus applies at once', () => {
    const g = table();
    g.act(0).cast({ name: HERALD, zone: 'hand', nth: 0 }).pay();
    g.passAll();
    answer(g, ['red', 'blue', 'red']);
    g.expect.pt({ name: HERALD, zone: 'battlefield' }, 9, 6);
    g.expect.pt(bear(0), 5, 2);
    g.expect.pt(bear(1), 2, 5);
    g.expect.pt(bear(2), 5, 2);
  });

  test('two of them: each counts its own answers', () => {
    const g = table();
    g.act(0).cast({ name: HERALD, zone: 'hand', nth: 0 }).pay();
    g.passAll();
    answer(g, ['red', 'red', 'red']);
    g.act(0).cast({ name: HERALD, zone: 'hand', nth: 0 }).pay();
    g.passAll();
    answer(g, ['blue', 'red', 'blue']);
    g.expect.pt(bear(0), 5, 5);
    g.expect.pt(bear(1), 8, 2);
    g.expect.pt(bear(2), 5, 5);
  });

  test('a player who has left the game is not asked', () => {
    const g = table();
    g.act(0).cast({ name: HERALD, zone: 'hand', nth: 0 }).pay();
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    g.act(0).chooseOption('red');
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', seat: 2 });
    g.act(2).chooseOption('blue');
    g.expect.pt(bear(2), 2, 5);
  });

  test('the bonus ends when it leaves the battlefield', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(HERALD, { chosen: { playerOptions: { 0: 'red', 1: 'red', 2: 'blue' } } })
      .battlefield(BEARS)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .build();
    g.expect.pt(bear(0), 5, 2);
    g.act(0).cast('Murder', { targets: [HERALD], pay: true });
    g.passAll();
    g.expect.pt(bear(0), 2, 2);
  });
});

describe('a token that asks every player as it is created', () => {
  test('each player is asked before the token exists, and it keeps their answers', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand('SYNTHETIC Banner Summons')
      .battlefield('Plains')
      .build();
    g.act(0).cast('SYNTHETIC Banner Summons').pay();
    g.passAll();
    g.act(0).chooseOption('red');
    g.act(1).chooseOption('blue');
    g.act(2).chooseOption('blue');
    const token = Object.values(g.state.objects).find((o) => o.token !== null);
    expect(token?.chosen?.playerOptions).toEqual({ 0: 'red', 1: 'blue', 2: 'blue' });
  });
});

describe('asked as a land is played and as a card is returned', () => {
  const asked = (g: { state: { pending: unknown } }) => g.state.pending;

  test('a land: every player is asked before it enters', () => {
    const g = scenario({ seats: 3 }).seat(0).hand('SYNTHETIC Contested Field').build();
    g.act(0).playLand('SYNTHETIC Contested Field');
    g.act(0).chooseOption('blue');
    g.act(1).chooseOption('red');
    g.act(2).chooseOption('blue');
    const field = Object.values(g.state.objects).find((o) => o.zone === 'battlefield');
    expect(field?.chosen?.playerOptions).toEqual({ 0: 'blue', 1: 'red', 2: 'blue' });
    expect(asked(g)).toMatchObject({ kind: 'priority' });
  });

  test('the active player is asked first, whatever their seat (CR 101.4)', () => {
    const g = scenario({ seats: 4 })
      .seat(2)
      .hand('SYNTHETIC Contested Field')
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).playLand('SYNTHETIC Contested Field');
    for (const seat of [2, 3, 0, 1] as const) {
      expect(asked(g)).toMatchObject({ kind: 'chooseOption', seat });
      g.act(seat).chooseOption('red');
    }
    expect(asked(g)).toMatchObject({ kind: 'priority' });
  });

  test('a card returned from a graveyard: every player is asked again', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .graveyard('SYNTHETIC Herald of Two Banners')
      .hand('SYNTHETIC Raise Dead')
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .build();
    g.act(0).cast('SYNTHETIC Raise Dead', {
      targets: ['SYNTHETIC Herald of Two Banners'],
      pay: true,
    });
    g.passAll();
    g.act(0).chooseOption('blue');
    g.act(1).chooseOption('red');
    g.act(2).chooseOption('red');
    g.expect.pt('SYNTHETIC Herald of Two Banners', 6, 9);
  });
});
