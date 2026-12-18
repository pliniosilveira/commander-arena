// Gyrus, Waker of Corpses (issue 208, deck support Nature's Vengeance). The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override and is played through
// applyAction at three seats. Pins: CR 614.1c and 122.6 (the counters it enters with, the mana spent to cast it), CR 208.1 (the power compared with Gyrus's, as it is now), CR 400.7j and
// 608.2c ("that card" is the card the exile moved), CR 707.2 and 111.4 (the token copies the printed card), CR 508.4 (tapped and attacking, never declared; the controller chooses what it
// attacks), CR 603.7 (the delayed exile at end of combat), CR 701.14 (a spell or ability that makes a token that is a copy; the copy's enters trigger works).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const gyrus = real('Gyrus, Waker of Corpses');
const NAME = gyrus.name;
const FILLER = ['Island', 'Island', 'Island', 'Island'];

// A creature card that gains its controller 3 life when it enters, 1 power, so that a copy's enters trigger is seen (ruling 2018-07-13).
const healer = parsed('SYNTHETIC Healer', 'Creature — Cleric', 'When ~ enters, you gain 3 life.', {
  manaCost: '{W}',
  power: '1',
  toughness: '1',
  colors: ['W'],
});

const board = (graveyard: readonly string[], counters = 4) =>
  scenario({ seats: 3 })
    .define(gyrus)
    .define(healer)
    .seat(0)
    .library(...FILLER)
    .graveyard(...graveyard)
    .battlefield(NAME, { counters: { '+1/+1': counters } })
    .seat(1)
    .library(...FILLER)
    .graveyard('Yargle, Glutton of Urborg')
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

type Game = ReturnType<typeof board>;

/** Gyrus attacks player 1 and the trigger is on the stack, targeting nothing yet. */
function attack(g: Game) {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: NAME, target: { player: 1 } }]);
}

const copyOnBattlefield = (g: Game, name: string) =>
  g.find({ name, zone: 'battlefield', seat: 0 }).filter((o) => o.id !== undefined);

describe('Gyrus is valid and supported', () => {
  test('valid; the trigger exiles the target, copies the card tapped and attacking, and exiles the token at end of combat', () => {
    expect(validateCard(gyrus)).toEqual([]);
    const json = JSON.stringify(gyrus.faces);
    expect(json).toContain('"powerLessThanSource":true');
    expect(json).toContain('"kind":"copyOf"');
    expect(json).toContain('"kind":"enterAttacking"');
    expect(json).toContain('"kind":"delayedTrigger"');
    expect(json).toContain('"manaSpent"');
  });
});

describe('it enters with a counter for each mana spent to cast it (CR 614.1c, ruling 2018-07-13)', () => {
  const cast = (x: number, lands: readonly string[]) => {
    const g = scenario({ seats: 3 })
      .define(gyrus)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(...lands)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { x, pay: true });
    g.passAll();
    return g;
  };

  test('X = 2: {2}{B}{R}{G} is five mana, so five counters', () => {
    const g = cast(2, ['Swamp', 'Mountain', 'Forest', 'Island', 'Island']);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(NAME, { '+1/+1': 5 });
    g.expect.pt(NAME, 5, 5);
  });

  test('X = 0: three counters (the mana value of the spell with X = 0)', () => {
    const g = cast(0, ['Swamp', 'Mountain', 'Forest']);
    g.expect.counters(NAME, { '+1/+1': 3 });
  });
});

describe('the attack trigger: "exile target creature card with lesser power from your graveyard" (CR 208.1)', () => {
  test('only a creature card of your graveyard with less power than Gyrus is a target', () => {
    const g = board(
      ['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Yargle, Glutton of Urborg'],
      4,
    );
    attack(g);
    g.expect.pending('targets', 0);
    // Gyrus is a 4/4: the 4-power Angel and the 9-power Yargle are not legal, the Bears are; so is not the Yargle of seat 1's graveyard.
    expect(() => g.act(0).chooseTargets({ name: 'Serra Angel', seat: 0 })).toThrow();
    expect(() => g.act(0).chooseTargets({ name: 'Yargle, Glutton of Urborg', seat: 0 })).toThrow();
    expect(() => g.act(0).chooseTargets({ name: 'Yargle, Glutton of Urborg', seat: 1 })).toThrow();
    g.act(0).chooseTargets({ name: 'Grizzly Bears', seat: 0 });
    g.expect.invariants();
  });

  test('a card that is the only legal target is chosen as the trigger is put on the stack (CR 603.3d)', () => {
    const g = board(['Grizzly Bears', 'Serra Angel'], 4);
    attack(g);
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(g.state.stack).toHaveLength(1);
  });

  test('a graveyard with no card of less power: the trigger has no target and does nothing', () => {
    const g = board(['Serra Angel'], 4);
    attack(g);
    g.passAll();
    expect(copyOnBattlefield(g, 'Serra Angel')).toHaveLength(0);
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('"If you do, create a token that\'s a copy of that card and that\'s tapped and attacking" (CR 508.4, 707.2, 111.4)', () => {
  const resolve = (g: Game, name: string) => {
    attack(g);
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ name, seat: 0 });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
  };

  test("accepting exiles the card and makes a tapped, attacking copy that attacks what its controller chooses (ruling: not Gyrus's player)", () => {
    const g = board(['Grizzly Bears', 'Serra Angel'], 4);
    resolve(g, 'Grizzly Bears');
    g.act(0).accept();
    // The controller chooses what the token attacks (CR 508.4): another player than Gyrus attacks.
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected the attack choice, got ${d?.kind}`);
    expect(d).toMatchObject({ seat: 0, purpose: 'attackTarget' });
    expect(d.options).toEqual(['player:1', 'player:2']);
    g.act(0).chooseOption('player:2');
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    const [token] = copyOnBattlefield(g, 'Grizzly Bears');
    if (token === undefined) throw new Error('no token');
    expect(token.tapped).toBe(true);
    g.expect.combat({
      attackers: [NAME, token.id],
      targets: [
        { attacker: NAME, target: { player: 1 } },
        { attacker: token.id, target: { player: 2 } },
      ],
    });
    g.expect.invariants();
  });

  test('the token was never declared as an attacker: it does not trigger "whenever a creature attacks" and Gyrus triggers once', () => {
    const g = board(['Grizzly Bears'], 4);
    resolve(g, 'Grizzly Bears');
    g.act(0).accept();
    g.act(0).chooseOption('player:1');
    // Only the Gyrus trigger itself was ever on the stack: the token's arrival triggered nothing (CR 508.4).
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('the copy has the card as printed, and its enters trigger works (ruling 2018-07-13)', () => {
    const g = board([healer.name], 4);
    const before = g.state.seats[0]?.life ?? 0;
    resolve(g, healer.name);
    g.act(0).accept();
    g.act(0).chooseOption('player:1');
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(before + 3);
    g.expect.invariants();
  });

  test('declining leaves the card in the graveyard and makes no token', () => {
    const g = board(['Grizzly Bears'], 4);
    resolve(g, 'Grizzly Bears');
    g.act(0).decline();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    expect(copyOnBattlefield(g, 'Grizzly Bears')).toHaveLength(0);
    g.expect.invariants();
  });

  test('the token is exiled at end of combat (CR 603.7)', () => {
    const g = board(['Grizzly Bears'], 4);
    resolve(g, 'Grizzly Bears');
    g.act(0).accept();
    g.act(0).chooseOption('player:1');
    expect(copyOnBattlefield(g, 'Grizzly Bears')).toHaveLength(1);
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(copyOnBattlefield(g, 'Grizzly Bears')).toHaveLength(0);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('what is still refused', () => {
  const status = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Gyrus Variant',
        manaCost: '{3}{G}',
        typeLine: 'Creature — Hydra',
        oracleText: text,
        power: '2',
        toughness: '2',
        colors: ['G'],
      }),
    ).support.status;

  test('the same wording with an exile of a graveyard card and a copy of "that card" is supported (control)', () => {
    expect(
      status(
        "{T}: Exile target creature card from your graveyard. Create a token that's a copy of that card.",
      ),
    ).toBe('supported');
  });

  test('"that card" after an exile of a permanent on the battlefield is not the card in exile', () => {
    expect(
      status("{T}: Exile target creature. Create a token that's a copy of that card."),
    ).not.toBe('supported');
  });

  test('"tapped and attacking" outside an ability of an attack is refused (CR 508.4: nothing says what it attacks)', () => {
    expect(
      status(
        "{T}: Exile target creature card from your graveyard. Create a token that's a copy of that card and that's tapped and attacking.",
      ),
    ).not.toBe('supported');
  });

  test('"with greater power" is not read as a limit of the source', () => {
    expect(
      status(
        "Whenever ~ attacks, you may exile target creature card with greater power from your graveyard. If you do, create a token that's a copy of that card.",
      ),
    ).not.toBe('supported');
  });
});
