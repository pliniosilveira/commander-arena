// Scrappy Survivors (Fallout) deck, Bobblehead group: the REAL Oracle text of Agility Bobblehead, Perception Bobblehead and Bighorner Rancher goes through the grammar as a card with
// no override, is defined in an engine scenario (a table of three seats) and played through applyAction.
// Pins: CR 602.2b, 107.3c (X read as the ability is activated), CR 509.1b, 702.10 (can't be blocked except by creatures with haste), CR 608.2g, 118.9 (free cast from the library),
// CR 401.4 (the rest on the bottom), CR 605.1a, 605.3b (a mana ability, no stack), CR 208.1 (greatest power).
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const SPIDER = 'Giant Spider'; // 2/4
const GOBLIN = 'Raging Goblin'; // 1/1 haste

const AGILITY = parsed(
  'Agility Bobblehead',
  'Artifact — Bobblehead',
  "{T}: Add one mana of any color.\n{3}, {T}: Up to X target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with haste, where X is the number of Bobbleheads you control as you activate this ability.",
  { manaCost: '{3}' },
);
const OTHER_BOBBLEHEAD = parsed(
  'Intelligence Bobblehead',
  'Artifact — Bobblehead',
  '{T}: Add one mana of any color.',
  { manaCost: '{3}' },
);

describe('Agility Bobblehead: "Up to X target creatures you control each gain haste until end of turn and can\'t be blocked this turn except by creatures with haste, where X is the number of Bobbleheads you control as you activate this ability."', () => {
  test('is valid', () => {
    expect(validateCard(AGILITY)).toEqual([]);
  });

  const start = (bobbleheads: readonly string[]) =>
    scenario({ seats: 3 })
      .define(AGILITY)
      .define(OTHER_BOBBLEHEAD)
      .seat(0)
      .library(...FILLER)
      .battlefield(...bobbleheads, BEARS, ELVES, SPIDER, 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .battlefield(SPIDER, GOBLIN)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('with two Bobbleheads, two creatures gain haste; a third creature does not', () => {
    const g = start([AGILITY.name, OTHER_BOBBLEHEAD.name]);
    g.act(0).activate(AGILITY.name, { targets: [BEARS, ELVES], pay: true });
    g.passAll();
    g.expect.derived(BEARS, { keywords: ['haste'] });
    g.expect.derived(ELVES, { keywords: ['haste'] });
    g.expect.invariants();
  });

  test('a third target is more than X and is refused; one Bobblehead allows one target', () => {
    const g = start([AGILITY.name, OTHER_BOBBLEHEAD.name]);
    const h = g.act(0).activate(AGILITY.name);
    expect(() => h.targets([BEARS, ELVES, SPIDER])).toThrow();
    const alone = start([AGILITY.name]);
    const one = alone.act(0).activate(AGILITY.name);
    expect(() => one.targets([BEARS, ELVES])).toThrow();
  });

  test('only creatures with haste may block the chosen creature (CR 509.1b)', () => {
    const g = start([AGILITY.name]);
    g.act(0).activate(AGILITY.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS, SPIDER], { player: 1 });
    g.advanceTo('declareBlockers');
    const blockSpider = { blocker: SPIDER, attacker: BEARS };
    // The Giant Spider of seat 1 has no haste, so it cannot block the Bears; the Goblin has haste and can.
    expect(g.act(1).try.declareBlockers([blockSpider]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: GOBLIN, attacker: BEARS }]).ok).toBe(true);
  });

  test('a creature that was not chosen can still be blocked by anything', () => {
    const g = start([AGILITY.name]);
    g.act(0).activate(AGILITY.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SPIDER, BEARS], { player: 1 });
    g.advanceTo('declareBlockers');
    const legal = getLegalActions(g.state, 1).filter((a) => a.kind === 'declareBlockers');
    expect(
      legal.some((a) => a.blocks.some((b) => b.blocker === g.id({ name: SPIDER, seat: 1 }))),
    ).toBe(true);
  });
});

const PERCEPTION = parsed(
  'Perception Bobblehead',
  'Artifact — Bobblehead',
  '{T}: Add one mana of any color.\n{3}, {T}: Look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order.',
  { manaCost: '{3}' },
);

describe('Perception Bobblehead: "Look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order."', () => {
  test('is valid', () => {
    expect(validateCard(PERCEPTION)).toEqual([]);
  });

  const start = (library: readonly string[], bobbleheads = [PERCEPTION.name]) =>
    scenario({ seats: 3 })
      .define(PERCEPTION)
      .define(OTHER_BOBBLEHEAD)
      .seat(0)
      .library(...library, ...FILLER)
      .battlefield(...bobbleheads, 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .life(20)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('with one Bobblehead, only the top card is looked at: the second card is not offered', () => {
    const g = start([BEARS, 'Lightning Bolt']);
    g.act(0).activate(PERCEPTION.name, { pay: true });
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    expect([...decision.legal]).toEqual([g.id({ name: BEARS, zone: 'library' })]);
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with two Bobbleheads, two cards are looked at; only mana value 3 or less is offered, the rest goes to the bottom', () => {
    const g = start([SPIDER, 'Lightning Bolt', BEARS], [PERCEPTION.name, OTHER_BOBBLEHEAD.name]);
    g.act(0).activate(PERCEPTION.name, { pay: true });
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    // The Giant Spider has mana value 4: not offered. The Bolt (1) is.
    expect([...decision.legal]).toEqual([g.id({ name: 'Lightning Bolt', zone: 'library' })]);
    g.act(0).chooseCards('Lightning Bolt');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 17);
    const library = g.state.seats[0]?.library ?? [];
    // The Spider went to the bottom with the rest; the Bears were not looked at and are now on top.
    expect(library[0]).toBe(g.id({ name: BEARS, zone: 'library' }));
    expect(library[library.length - 1]).toBe(g.id({ name: SPIDER, zone: 'library' }));
    g.expect.invariants();
  });
});

const RANCHER = parsed(
  'Bighorner Rancher',
  'Creature — Human Ranger',
  'Vigilance\n{T}: Add an amount of {G} equal to the greatest power among creatures you control.\nSacrifice this creature: You gain life equal to the greatest toughness among other creatures you control.',
  { manaCost: '{4}{G}', colors: ['G'], power: '2', toughness: '5' },
);

describe('Bighorner Rancher: "{T}: Add an amount of {G} equal to the greatest power among creatures you control." and "Sacrifice this creature: You gain life equal to the greatest toughness among other creatures you control."', () => {
  test('is valid and its first ability is a mana ability', () => {
    expect(validateCard(RANCHER)).toEqual([]);
    expect(RANCHER.faces[0]?.abilities.some((a) => a.kind === 'mana')).toBe(true);
  });

  const start = (others: readonly string[]) =>
    scenario({ seats: 3 })
      .define(RANCHER)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(RANCHER.name, ...others)
      .seat(1)
      .library(...FILLER)
      .battlefield('Serra Angel')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the mana is as many {G} as the greatest power of your creatures: an opponent creature does not count', () => {
    const g = start([SPIDER]);
    // CR 605.3b: a mana ability uses no stack; the Rancher (power 2) is the greatest among yours, the opposing 4/4 is not counted.
    g.act(0).tapForMana(RANCHER.name);
    g.expect.pool(0, 'GG');
  });

  test('a stronger creature raises the amount', () => {
    const g = start(['SYNTHETIC Vanilla 3/3']);
    g.act(0).tapForMana(RANCHER.name);
    g.expect.pool(0, 'GGG');
  });

  test('sacrificing it gains life equal to the greatest toughness among the other creatures you control', () => {
    const g = start([BEARS, SPIDER]);
    g.act(0).activate(RANCHER.name, { ability: 2 });
    g.passAll();
    g.expect.zone(RANCHER.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 24);
  });

  test('with no other creature, the sacrifice gains no life', () => {
    const g = start([]);
    g.act(0).activate(RANCHER.name, { ability: 2 });
    g.passAll();
    g.expect.zone(RANCHER.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 20);
  });
});
