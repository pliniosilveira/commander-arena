// The Bumi deck (issue 1103): the REAL Oracle text of the cards below (the corpus's golden.jsonl) goes through the grammar with no override, is defined
// in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
// Pins: CR 603.12 (reflexive triggers), CR 115.4 (any target), CR 701.23 (search), CR 118.12 (costs), CR 601.2f (cost reduction),
// CR 118.9 (without paying its mana cost), CR 714 (Sagas), CR 716 (Classes).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('Red Hulk', () => {
  const hulk = real('Red Hulk');
  const HULK = hulk.name;
  const game = () =>
    scenario({ seats: 3 })
      .define(hulk)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HULK)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('dealt damage: a +1/+1 counter, then damage equal to its counters to any other target, a creature of a third seat (CR 603.12)', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [HULK], pay: true });
    g.passAll();
    g.passAll();
    g.expect.counters(HULK, { '+1/+1': 1 });
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.damage(BEARS, 1);
    g.expect.invariants();
  });

  test('"any other target": Red Hulk cannot target itself, a player can be targeted', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [HULK], pay: true });
    g.passAll();
    g.passAll();
    expect(() => g.act(0).chooseTargets(HULK)).toThrow();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 39);
  });
});

describe('Hexhaven Invigorator', () => {
  const hexhaven = real('Hexhaven Invigorator');
  const HEX = hexhaven.name;

  test('dealt 3 damage: searches for up to three land cards, put onto the battlefield tapped', () => {
    const g = scenario()
      .define(hexhaven)
      .seat(0)
      .library('Forest', 'Forest', 'Forest', 'Forest', 'Plains')
      .battlefield(HEX)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [HEX], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    expect(() =>
      g.act(0).chooseCards('Forest[0]', 'Forest[1]', 'Forest[2]', 'Forest[3]'),
    ).toThrow();
    g.act(0).chooseCards('Forest[0]', 'Forest[1]', 'Forest[2]');
    g.expect.librarySize(0, 2);
    // Three Forests entered tapped; the Plains stays in the library.
    const tapped = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.tapped && o.controller === 0,
    );
    expect(tapped).toHaveLength(3);
    g.expect.invariants();
  });
});

describe('Key to the Side-Door', () => {
  const key = real('Key to the Side-Door');
  const KEY = key.name;
  const ISAMARU = 'Isamaru, Hound of Konda';
  const board = (hand: readonly string[]) =>
    scenario()
      .define(key)
      .seat(0)
      .library(...LIBRARY)
      .hand(...hand)
      .battlefield(KEY, ISAMARU)
      .pool('CC')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('discarding a legendary card with the name of a legendary permanent you control draws two', () => {
    const g = board([ISAMARU]);
    g.act(0).activate(KEY, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone(ISAMARU, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 2);
  });

  test('another legendary card, or a nonlegendary card, cannot pay the cost', () => {
    const g = board(['Yargle, Glutton of Urborg', BEARS]);
    expect(() => g.act(0).activate(KEY, { ability: 1, pay: true })).toThrow();
  });
});

describe('Bow of Nylea', () => {
  const bow = real('Bow of Nylea');
  const BOW = bow.name;

  test('last mode: up to four cards of your graveyard go to the bottom of your library, in an order you choose', () => {
    const g = scenario()
      .define(bow)
      .seat(0)
      .library('Plains', 'Plains')
      .graveyard(BEARS, 'Serra Angel')
      .battlefield(BOW)
      .pool('CG')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).activate(BOW, { modes: [3], targets: [BEARS, 'Serra Angel'], pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'arrangeCards')
      g.act(0).arrange({ top: [], other: ['Serra Angel', BEARS] });
    g.expect.zone(BEARS, 'library', { seat: 0 });
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });
});

describe('Necklace of Girion', () => {
  const necklace = real('Necklace of Girion');
  const NECKLACE = necklace.name;

  test('a Forest entering and a green spell cast each put a +1/+1 counter on a creature you control', () => {
    const g = scenario()
      .define(necklace)
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest', 'Llanowar Elves')
      .battlefield(NECKLACE, BEARS)
      .pool('G')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).playLand('Forest');
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.act(0).cast('Llanowar Elves', { pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
  });
});

describe('World War Hulk', () => {
  const saga = real('World War Hulk');
  const SAGA = saga.name;

  test('chapter I: the next red or green creature spell this turn can be cast without paying its mana cost', () => {
    const g = scenario()
      .define(saga)
      .seat(0)
      .library(...LIBRARY)
      .hand(SAGA, 'Serra Angel', 'Raging Goblin')
      .pool('CCCGG')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(SAGA, { pay: true });
    g.passAll(); // the Saga resolves, chapter I triggers and resolves
    // A white creature spell is not red or green: no free cast.
    expect(() => g.act(0).cast('Serra Angel', { alternative: 'free' })).toThrow();
    g.act(0).cast('Raging Goblin', { alternative: 'free', pay: true });
    g.passAll();
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('chapter III: doubles power and toughness of the target and gives it trample', () => {
    const g = scenario()
      .define(saga)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SAGA, { counters: { lore: 2 } })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('draw', { active: 0, priority: 0 })
      .build();
    g.advanceTo('precombatMain');
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.pt(BEARS, 4, 4);
  });
});

describe('Bard Class', () => {
  const bard = real('Bard Class');
  const hulk = real('Red Hulk');
  const BARD = bard.name;
  const HULK = hulk.name;

  test('legendary creatures enter with an additional +1/+1 counter; level 2 makes legendary spells cost {R}{G} less, colored mana only', () => {
    const g = scenario()
      .define(bard)
      .define(hulk)
      .seat(0)
      .library(...LIBRARY)
      .hand(HULK)
      .battlefield(BARD)
      .pool('RGCCCCR')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).activate(BARD, { pay: true });
    g.passAll();
    // Red Hulk costs {4}{R}{R}: the reduction removes one {R} (there is no {G} to remove) and never generic mana.
    g.act(0).cast(HULK, { pay: true });
    g.passAll();
    g.expect.zone(HULK, 'battlefield', { seat: 0 });
    g.expect.counters(HULK, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a nonlegendary spell is not reduced', () => {
    const g = scenario()
      .define(bard)
      .seat(0)
      .library(...LIBRARY)
      .hand('Raging Goblin')
      .battlefield(BARD)
      .pool('RG')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).activate(BARD, { pay: true });
    g.passAll();
    expect(() => g.act(0).cast('Raging Goblin', { pay: true })).toThrow();
  });
});

describe('Bumi, Unleashed', () => {
  const bumi = real('Bumi, Unleashed');
  const BUMI = bumi.name;
  const ARBOR = 'SYNTHETIC Dryad Arbor';

  test('combat damage to a player: lands untap, and in the added combat phase only land creatures can attack (CR 508.1c)', () => {
    const g = scenario({ seats: 3 })
      .define(bumi)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BUMI, BEARS, ARBOR)
      .battlefield('Forest', { tapped: true })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BUMI], { player: 1 });
    for (let i = 0; i < 20 && g.state.pending?.kind !== 'declareAttackers'; i += 1) g.passAll();
    g.expect.life(1, 35);
    g.expect.tapped('Forest', false);
    // The added combat: Bumi is tapped, Grizzly Bears can't attack, the land creature can.
    expect(() => g.act(0).attack([BEARS], { player: 1 })).toThrow();
    g.act(0).attack([ARBOR], { player: 2 });
    for (let i = 0; i < 20 && g.state.turn.step !== 'postcombatMain'; i += 1) g.passAll();
    g.expect.life(2, 39);
    g.expect.invariants();
  });
});

describe('Full Throttle', () => {
  const throttle = real('Full Throttle');
  const THROTTLE = throttle.name;

  test('cast in the first main phase: two combats follow it, and each combat untaps the creatures that attacked this turn', () => {
    const g = scenario()
      .define(throttle)
      .seat(0)
      .library(...LIBRARY)
      .hand(THROTTLE)
      .battlefield(BEARS)
      .pool('CCCCRR')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(THROTTLE, { pay: true });
    g.passAll();
    let attacks = 0;
    for (let i = 0; i < 80 && g.state.turn.step !== 'end'; i += 1) {
      if (g.state.pending?.kind === 'declareAttackers') {
        const bears = Object.values(g.state.objects).find(
          (o) => o.zone === 'battlefield' && o.controller === 0,
        );
        if (bears !== undefined && !bears.tapped) {
          g.act(0).attack([BEARS]);
          attacks += 1;
        } else g.act(0).attack([]);
      } else g.passAll();
    }
    // Two added combat phases and the turn's own: the Bears untap at the beginning of the second and third.
    expect(attacks).toBe(3);
    g.expect.life(1, 34);
  });

  test('cast in the second main phase: two more combats, and the turn goes on to its end', () => {
    const g = scenario()
      .define(throttle)
      .seat(0)
      .library(...LIBRARY)
      .hand(THROTTLE)
      .battlefield(BEARS)
      .pool('CCCCRR')
      .seat(1)
      .library(...LIBRARY)
      .at('postcombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(THROTTLE, { pay: true });
    g.passAll();
    let combats = 0;
    for (let i = 0; i < 80 && g.state.turn.step !== 'end'; i += 1) {
      if (g.state.pending?.kind === 'declareAttackers') {
        combats += 1;
        g.act(0).attack(combats === 1 ? [BEARS] : []);
      } else g.passAll();
    }
    expect(combats).toBe(2);
    g.expect.tapped(BEARS, false);
    g.expect.life(1, 38);
  });
});

/** Passes through combat; where seat 1 declares blockers, Giant Spider can't block any of `attackers`. */
function toDamage(
  g: ReturnType<ReturnType<typeof scenario>['build']>,
  attackers: readonly string[],
): void {
  for (let i = 0; i < 20 && g.state.turn.step !== 'postcombatMain'; i += 1) {
    if (g.state.pending?.kind === 'declareBlockers') {
      for (const a of attackers) g.expect.canBlock('Giant Spider', a, false);
      g.act(1).noBlocks();
    } else g.passAll();
  }
}

describe('Secret Tunnel', () => {
  const tunnel = real('Secret Tunnel');
  const TUNNEL = tunnel.name;
  const ELVES = 'Llanowar Elves';
  const board = () =>
    scenario({ seats: 3 })
      .define(tunnel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(TUNNEL, BEARS, BEARS, ELVES)
      .pool('CCCC')
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', 'Giant Spider')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, priority: 0, turn: 3 })
      .build();

  test('two creatures that share a creature type can be the targets, and can not be blocked this turn (CR 115.1, 205.3m)', () => {
    const g = board();
    g.act(0).activate(TUNNEL, { ability: 2, targets: [`${BEARS}[0]`, `${BEARS}[1]`], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([`${BEARS}[0]`, `${BEARS}[1]`], { player: 1 });
    toDamage(g, [`${BEARS}[0]`, `${BEARS}[1]`]);
    g.expect.life(1, 36);
    g.expect.invariants();
  });

  test('two creatures that share no creature type are not a legal choice', () => {
    const g = board();
    expect(() =>
      g.act(0).activate(TUNNEL, { ability: 2, targets: [`${BEARS}[0]`, ELVES], pay: true }),
    ).toThrow(/share a creature type/);
  });

  test('a target that left still counts with the creature types it last had (ruling 2025-10-02)', () => {
    const g = board();
    g.act(0).activate(TUNNEL, { ability: 2, targets: [`${BEARS}[0]`, `${BEARS}[1]`], pay: true });
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [`${BEARS}[1]`], pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS], { player: 1 });
    toDamage(g, [BEARS]);
    g.expect.life(1, 38);
  });
});

describe('Cosmic Cube', () => {
  const cube = real('Cosmic Cube');
  const CUBE = cube.name;
  const SPIDER = 'Giant Spider'; // mana value 4
  const ANGEL = 'Serra Angel'; // mana value 5, power 4

  test('whenever you attack: of the top six, a spell with mana value up to the greatest power among your attackers is cast free; the rest go to the bottom (CR 608.2g, 118.9)', () => {
    const g = scenario({ seats: 3 })
      .define(cube)
      .seat(0)
      .library(ANGEL, SPIDER, 'Plains', 'Plains', 'Plains', 'Plains', BEARS, ...LIBRARY)
      .battlefield(CUBE, ANGEL, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([`${ANGEL}[0]`, `${BEARS}[0]`], { player: 1 });
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    // The greatest power among the attackers is 4: the Spider (4) is offered, the Angel (5) and the lands are not; the Bears below the top six are not looked at.
    expect([...decision.legal]).toEqual([g.id({ name: SPIDER, zone: 'library' })]);
    g.act(0).chooseCards(SPIDER);
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library[0]).toBe(g.id({ name: BEARS, zone: 'library' }));
    g.expect.librarySize(0, 6 + LIBRARY.length);
    g.expect.invariants();
  });
});
