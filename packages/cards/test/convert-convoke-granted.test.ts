// Cards that give a spell convoke, read which spells have it and which creatures convoked a spell, with the REAL Oracle text of the corpus's golden.jsonl, played through applyAction
// with three seats: Wand of the Worldsoul, Flockchaser Phantom, Kasla, Joyful Stormsculptor, Saint Traft and Rem Karolus, Venerated Loxodon, Everything Comes to Dust Peri Brown, Cut Short
// and Temporal Cleansing.
// Pins CR 702.51a-c (convoke and the creatures that convoked a spell), 608.2h (as they last were), 700.6 (historic), 310.9 (battles and their protectors).
import { readFileSync } from 'node:fs';
import { type CardDefinition, createRng, determinize, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const WAND = 'Wand of the Worldsoul';
const PHANTOM = 'Flockchaser Phantom';
const KASLA = 'Kasla, the Broken Halo';
const SCULPTOR = 'Joyful Stormsculptor';
const TRAFT = 'Saint Traft and Rem Karolus';
const LOXODON = 'Venerated Loxodon';
const DUST = 'Everything Comes to Dust';
const PERI = 'Peri Brown';
const CUT = 'Cut Short';
const CLEANSING = 'Temporal Cleansing';
const ANGEL = 'Angel of Salvation';
const BIGGER = 'Bigger on the Inside';
const TRAP = "The Toymaker's Trap";
const NAMES = [
  WAND,
  PHANTOM,
  KASLA,
  SCULPTOR,
  TRAFT,
  LOXODON,
  DUST,
  PERI,
  CUT,
  CLEANSING,
  ANGEL,
  BIGGER,
  TRAP,
];
const CARDS = new Map(NAMES.map((n) => [n, real(n)]));

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const many = (name: string, n: number): string[] => Array.from({ length: n }, () => name);

function table(hand: readonly string[], board: readonly string[]) {
  let b = scenario({ seats: 3 });
  for (const c of CARDS.values()) b = b.define(c);
  b = b
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(...board)
    .library(...FILLER);
  for (const seat of [1, 2])
    b = b
      .seat(seat)
      .life(20)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

type Game = ReturnType<typeof table>;

const id = (g: Game, name: string, nth = 0) => g.id({ name, zone: 'battlefield', seat: 0, nth });

/** Answers convoke with the creatures named (in order, same names counted), then pays the rest with lands. */
function convoke(g: Game, creatures: readonly ReturnType<typeof id>[]): void {
  if (g.state.pending?.kind === 'choosePayOptions')
    g.act(0).choose({ kind: 'choosePayOptions', objects: [...creatures] });
  if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
}

const counters = (g: Game, name: string, nth = 0): Record<string, number> => ({
  ...(g.state.objects[id(g, name, nth)]?.counters ?? {}),
});

describe('every card is valid', () => {
  test.each(NAMES)('%s', (name) => {
    expect(validateCard(CARDS.get(name) as CardDefinition)).toEqual([]);
  });
});

describe('Wand of the Worldsoul: the next spell has convoke (CR 702.51a)', () => {
  test('creatures pay for it, and Kasla sees a spell that has convoke', () => {
    const g = table(['Grizzly Bears'], [WAND, KASLA, 'Grizzly Bears', 'Llanowar Elves']);
    g.act(0).activate(WAND);
    g.passAll();
    g.act(0).cast('Grizzly Bears');
    convoke(g, [id(g, 'Llanowar Elves'), id(g, 'Grizzly Bears')]);
    // Kasla: scry 2, then draw.
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'arrangeCards', seat: 0 });
  });

  test('without it the same spell has no convoke, so nothing but mana pays', () => {
    const g = table(['Grizzly Bears'], [KASLA, 'Grizzly Bears', 'Llanowar Elves']);
    expect(() => g.act(0).cast('Grizzly Bears')).toThrow();
  });
});

describe('Flockchaser Phantom (CR 702.51a)', () => {
  test('attacking gives the next spell convoke', () => {
    const g = table(['Grizzly Bears'], [PHANTOM, 'Grizzly Bears', 'Llanowar Elves']);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: PHANTOM, target: { player: 1 } }]);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast('Grizzly Bears');
    convoke(g, [id(g, 'Llanowar Elves'), id(g, 'Grizzly Bears')]);
    g.passAll();
    g.expect.invariants();
  });
});

describe('Venerated Loxodon (CR 702.51c)', () => {
  test('a +1/+1 counter on each creature that convoked it and on no other', () => {
    const g = table(
      [LOXODON],
      [...many('Plains', 3), 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears'],
    );
    g.act(0).cast(LOXODON);
    convoke(g, [id(g, 'Grizzly Bears', 0), id(g, 'Grizzly Bears', 1)]);
    g.passAll();
    expect(counters(g, 'Grizzly Bears', 0)).toEqual({ '+1/+1': 1 });
    expect(counters(g, 'Grizzly Bears', 1)).toEqual({ '+1/+1': 1 });
    expect(counters(g, 'Grizzly Bears', 2)).toEqual({});
    expect(counters(g, LOXODON)).toEqual({});
    g.expect.invariants();
  });
});

describe('Everything Comes to Dust (CR 702.51c, 205.3m)', () => {
  test('the creatures that share a type with a convoker stay; the rest, artifacts and enchantments go', () => {
    const g = table(
      [DUST],
      [...many('Plains', 10), 'Llanowar Elves', 'Llanowar Elves', 'Grizzly Bears', WAND],
    );
    g.act(0).cast(DUST);
    convoke(g, [id(g, 'Llanowar Elves', 0)]);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.zone(WAND, 'exile', { seat: 0 });
    expect(id(g, 'Llanowar Elves', 1)).toBeDefined();
    expect(id(g, 'Llanowar Elves', 0)).toBeDefined();
  });

  test('with no convoker every creature goes', () => {
    const g = table([DUST], [...many('Plains', 10), 'Llanowar Elves']);
    g.act(0).cast(DUST);
    convoke(g, []);
    g.passAll();
    g.expect.zone('Llanowar Elves', 'exile', { seat: 0 });
  });
});

describe('Peri Brown (CR 700.6, 702.51a)', () => {
  test('the first historic spell of the turn has convoke; the second does not', () => {
    const g = table(
      [WAND, WAND],
      [PERI, ...many('Plains', 6), 'Grizzly Bears', 'Llanowar Elves', 'Llanowar Elves'],
    );
    g.act(0).cast({ name: WAND, zone: 'hand', nth: 0 });
    convoke(g, [id(g, 'Llanowar Elves', 0)]);
    g.passAll();
    expect(g.state.turn.step).toBe('precombatMain');
    g.act(0).cast({ name: WAND, zone: 'hand', nth: 0 });
    // No question of convoke: it is paid with mana.
    expect(g.state.pending?.kind).not.toBe('choosePayOptions');
  });
});

describe('Saint Traft and Rem Karolus: becomes tapped (CR 603.2e, 608.2c)', () => {
  test('Human, then Spirit, then Angel in one turn, and nothing the fourth time', () => {
    const g = table(many(LOXODON, 4), [TRAFT, ...many('Plains', 16)]);
    const tokens = (): string[] =>
      Object.values(g.state.objects)
        .filter((o) => o.zone === 'battlefield' && o.token !== null)
        .map((o) => o.token?.characteristics.name ?? '?')
        .sort();
    const after: string[][] = [];
    for (let i = 0; i < 4; i += 1) {
      g.act(0).cast({ name: LOXODON, zone: 'hand', nth: 0 });
      // Traft is tapped to pay (it becomes tapped), and the spell that has convoke untaps it.
      convoke(g, [id(g, TRAFT)]);
      if (g.state.pending?.kind === 'orderTriggers')
        g.act(0).choose({ kind: 'orderTriggers', order: [0, 1] });
      g.passAll();
      after.push(tokens());
      expect(g.state.objects[id(g, TRAFT)]?.tapped).toBe(false);
    }
    expect(after.map((t) => t.length)).toEqual([1, 2, 3, 3]);
  });
});

describe('Joyful Stormsculptor (CR 310.9, 702.51a)', () => {
  test('a spell that has convoke damages each opponent and each battle they protect, and no other battle', () => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS.values()) b = b.define(c);
    const g = b
      .seat(0)
      .life(20)
      .hand(LOXODON)
      .battlefield(SCULPTOR, ...many('Plains', 5))
      .battlefield('SYNTHETIC Vanilla Battle', { protector: 2 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield('SYNTHETIC Vanilla Battle', { protector: 0 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    const battle = (seat: number) =>
      g.state.objects[g.id({ name: 'SYNTHETIC Vanilla Battle', zone: 'battlefield', seat })];
    const before = [battle(0)?.counters.defense ?? 0, battle(1)?.counters.defense ?? 0];
    g.act(0).cast(LOXODON);
    convoke(g, []);
    g.passAll();
    expect([g.state.seats[0]?.life, g.state.seats[1]?.life, g.state.seats[2]?.life]).toEqual([
      20, 19, 19,
    ]);
    expect(battle(0)?.counters.defense).toBe((before[0] ?? 0) - 1);
    expect(battle(1)?.counters.defense).toBe(before[1]);
  });
});

describe('Cut Short (CR 602.2, 606.1)', () => {
  const WALKER = 'SYNTHETIC Loyalty Walker';

  test('a planeswalker activated this turn and a tapped creature are legal; others are not', () => {
    const g = table([CUT, CUT], [WALKER, ...many('Plains', 8), 'Grizzly Bears']);
    const cast = (target: string) =>
      g.act(0).cast({ name: CUT, zone: 'hand', nth: 0 }, { targets: [target] });
    expect(() => cast(WALKER)).toThrow();
    expect(() => cast('Grizzly Bears')).toThrow();
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    cast(WALKER);
    convoke(g, []);
    g.passAll();
    g.expect.zone(WALKER, 'graveyard', { seat: 0 });
  });

  test('a tapped creature is a legal target', () => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS.values()) b = b.define(c);
    const g = b
      .seat(0)
      .life(20)
      .hand(CUT)
      .battlefield(...many('Plains', 3))
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield('Grizzly Bears', { tapped: true })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(CUT, { targets: ['Grizzly Bears'] });
    convoke(g, []);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});

describe('Temporal Cleansing (CR 108.3, 401.7)', () => {
  test('the owner, not the caster, chooses second from the top', () => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS.values()) b = b.define(c);
    const bears = b
      .seat(0)
      .life(20)
      .hand(CLEANSING)
      .battlefield(...many('Island', 4))
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield('Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    bears.act(0).cast(CLEANSING, { targets: ['Grizzly Bears'] });
    convoke(bears, []);
    bears.passAll();
    expect(bears.state.pending).toMatchObject({ seat: 1 });
    const d = bears.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`asked ${d?.kind}`);
    bears.act(1).choose({ kind: 'chooseOption', option: d.options[0] as string });
    const library = bears.state.seats[1]?.library ?? [];
    const second = bears.state.objects[library[1] as keyof typeof bears.state.objects];
    expect(second?.zone).toBe('library');
    expect(bears.id({ name: 'Grizzly Bears', zone: 'library', seat: 1 })).toBe(library[1]);
  });
});

describe('Angel of Salvation (CR 601.2d, 615.7)', () => {
  test('the prevention is divided as the ability is put on the stack, each share a shield of its own', () => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS.values()) b = b.define(c);
    const g = b
      .seat(0)
      .life(20)
      .hand(ANGEL)
      .battlefield(...many('Plains', 8), 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand('Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt')
      .battlefield(...many('Mountain', 3))
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ANGEL);
    convoke(g, []);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
    const slot = d.specs[0];
    expect(slot).toMatchObject({ divide: 5, dividePrevents: true });
    const bears = g.id({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 });
    g.act(0).choose({
      kind: 'chooseTargets',
      targets: [
        { kind: 'player', seat: 0, specId: slot?.specId as string, share: 3 },
        { kind: 'object', id: bears, specId: slot?.specId as string, share: 2 },
      ],
    });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 0 }] });
    if (g.state.pending?.kind === 'payMana') g.act(1).payAuto();
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(20);
    g.act(0).pass();
    g.act(1).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: ['Grizzly Bears'] });
    if (g.state.pending?.kind === 'payMana') g.act(1).payAuto();
    g.passAll();
    // 2 of the 3 damage is prevented: the Bears (toughness 2) survives.
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.act(0).pass();
    g.act(1).cast({ name: 'Lightning Bolt', nth: 0 }, { targets: [{ player: 0 }] });
    if (g.state.pending?.kind === 'payMana') g.act(1).payAuto();
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(17);
  });
});

describe('Bigger on the Inside (CR 106.4, 605.1a, 702.85a)', () => {
  test('the target player adds two mana of a color it picks, and its next spell has cascade', () => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS.values()) b = b.define(c);
    const g = b
      .seat(0)
      .life(20)
      .hand(BIGGER, 'Grizzly Bears')
      .battlefield(...many('Plains', 2), ...many('Mountain', 2), ...many('Forest', 2))
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand('Grizzly Bears')
      .library('Llanowar Elves', ...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BIGGER, { targets: [{ name: 'Forest', nth: 0 }] });
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    const forest = g.id({ name: 'Forest', zone: 'battlefield', seat: 0, nth: 0 });
    g.act(0).activate(forest, { targets: [{ player: 0 }] });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`asked ${d?.kind}`);
    expect(d.seat).toBe(0);
    g.act(0).choose({ kind: 'chooseOption', option: 'green' });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['G', 'G']);
    expect(g.state.continuousEffects.map((e) => e.change)).toContainEqual(
      expect.objectContaining({ kind: 'nextSpell', seat: 0, grants: 'cascade' }),
    );
    // The mana pays for a creature, which cascades as it is cast.
    g.act(0).cast('Grizzly Bears');
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    expect(g.state.stack).toHaveLength(2);
  });
});

describe("The Toymaker's Trap (CR 608.2c-d, 400.7)", () => {
  const at = (seats: 3 | 4) => {
    let b = scenario({ seats });
    for (const c of CARDS.values()) b = b.define(c);
    let s = b
      .seat(0)
      .life(20)
      .battlefield(TRAP)
      .library(...FILLER);
    for (const seat of seats === 3 ? ([1, 2] as const) : ([1, 2, 3] as const)) {
      s = s
        .seat(seat)
        .life(20)
        .library(...FILLER);
    }
    return s.at('upkeep', { active: 0 }).build();
  };
  /** To seat 0's next upkeep, its trigger resolved up to the first question. */
  const upkeep = (g: ReturnType<typeof at>) => {
    do {
      g.advanceTo('upkeep', { turn: 'next' });
    } while (g.state.turn.activeSeat !== 0);
    g.passAll();
  };
  const run = () => {
    const g = at(3);
    upkeep(g);
    return g;
  };

  test('a wrong guess costs the guesser the number guessed and draws; the number is not offered again', () => {
    const g = run();
    const first = g.state.pending;
    if (first?.kind !== 'chooseOption') throw new Error(`asked ${first?.kind}`);
    expect([first.seat, first.purpose]).toEqual([0, 'secretNumber']);
    expect(first.options).toEqual(['1', '2', '3', '4', '5']);
    g.act(0).choose({ kind: 'chooseOption', option: '3' });
    g.act(0).choose({ kind: 'chooseOption', option: 'seat:2' });
    const guess = g.state.pending;
    if (guess?.kind !== 'chooseOption') throw new Error(`asked ${guess?.kind}`);
    expect([guess.seat, guess.purpose]).toEqual([2, 'numberGuess']);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(2).choose({ kind: 'chooseOption', option: '5' });
    expect(g.state.seats.map((s) => s.life)).toEqual([20, 20, 15]);
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    const trap = g.state.objects[g.id({ name: TRAP, zone: 'battlefield', seat: 0 })];
    expect(trap?.numbersChosen).toEqual([3]);
    g.passAll();
    upkeep(g);
    const next = g.state.pending;
    expect(next?.kind === 'chooseOption' ? next.options : next?.kind).toEqual(['1', '2', '4', '5']);
  });

  test('a right guess sacrifices it', () => {
    const g = run();
    g.act(0).choose({ kind: 'chooseOption', option: '2' });
    g.act(0).choose({ kind: 'chooseOption', option: 'seat:1' });
    g.act(1).choose({ kind: 'chooseOption', option: '2' });
    expect(g.state.seats.map((s) => s.life)).toEqual([20, 20, 20]);
    expect(Object.values(g.state.objects).find((o) => o.zone === 'graveyard')).toBeDefined();
  });

  test('the sample another seat plays on does not tell the number', () => {
    const g = run();
    g.act(0).choose({ kind: 'chooseOption', option: '3' });
    g.act(0).choose({ kind: 'chooseOption', option: 'seat:2' });
    const seen = new Set<number | null>();
    for (let seed = 0; seed < 40; seed += 1) {
      const sample = determinize(g.state, 2, createRng(seed));
      const head = sample.resolution?.queue[0];
      seen.add(head?.kind === 'secretNumberGuess' ? head.secret : null);
    }
    expect(seen.size).toBeGreaterThan(1);
    const own = determinize(g.state, 0, createRng(1)).resolution?.queue[0];
    expect(own?.kind === 'secretNumberGuess' ? own.secret : null).toBe(3);
  });
});
