// Ranks 2,500 to 3,000, group 1: static abilities. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, table, zoneNames } from './convert-2500-g2-helpers';

const ZAP = made({
  name: 'SYNTHETIC Zap',
  manaCost: '{R}',
  typeLine: 'Instant',
  oracleText: 'SYNTHETIC Zap deals 1 damage to target creature.',
});

describe('Nowhere to Run', () => {
  const NOWHERE = real('Nowhere to Run');
  const SHY = creature('Shy', 'Hexproof', 2, 5, '{G}');
  const WARD = creature('Warded', 'Ward {2}', 2, 5, '{G}');
  const WRAPPED = creature('Wrapped', 'Shroud', 2, 5, '{G}');

  const board = (withNowhere: boolean) =>
    table([NOWHERE, ZAP, SHY, WARD, WRAPPED], (b) => {
      // Seat 0 has the enchantment, seat 1 the creatures, seat 2 (another opponent of seat 1) acts too.
      const s0 = b.seat(0).hand(ZAP.name).battlefield('Mountain', WARD.name);
      if (withNowhere) s0.battlefield(NOWHERE.name);
      return s0
        .seat(1)
        .battlefield(SHY.name, WRAPPED.name)
        .battlefield(WARD.name, { label: 'their ward' })
        .seat(2)
        .hand(ZAP.name)
        .battlefield('Mountain', SHY.name);
    });

  test('hexproof does not stop the opponents; shroud still does', () => {
    const g = board(false);
    const theirs = { name: SHY.name, seat: 1 };
    expect(() =>
      g.act(0).cast({ name: ZAP.name, seat: 0 }, { targets: [theirs], pay: true }),
    ).toThrow();
    const h = board(true);
    expect(() =>
      board(true)
        .act(0)
        .cast({ name: ZAP.name, seat: 0 }, { targets: [WRAPPED.name], pay: true }),
    ).toThrow();
    h.act(0).cast(
      { name: ZAP.name, seat: 0 },
      { targets: [{ name: SHY.name, seat: 1 }], pay: true },
    );
    settle(h);
    expect(h.object({ name: SHY.name, seat: 1 }).damage).toBe(1);
    h.expect.invariants();
  });

  test('a third player may target them too; creatures of its controller keep hexproof', () => {
    const g = board(true);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(
      { name: ZAP.name, seat: 2 },
      { targets: [{ name: SHY.name, seat: 1 }], pay: true },
    );
    settle(g);
    expect(g.object({ name: SHY.name, seat: 1 }).damage).toBe(1);
  });

  test("ward does not trigger for the opponents' creatures", () => {
    const without = board(false);
    without.act(0).cast({ name: ZAP.name, seat: 0 }, { targets: ['their ward'], pay: true });
    expect(without.state.stack).toHaveLength(2);
    const g = board(true);
    g.act(0).cast({ name: ZAP.name, seat: 0 }, { targets: ['their ward'], pay: true });
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    expect(g.object('their ward').damage).toBe(1);
  });
});

describe('Charred Foyer // Warped Space', () => {
  const FOYER = real('Charred Foyer // Warped Space');
  const IMPULSE = made({
    name: 'SYNTHETIC Impulse',
    manaCost: '{0}',
    typeLine: 'Sorcery',
    oracleText: 'Exile the top twelve cards of your library. You may play them this turn.',
  });
  const BIG = made({
    name: 'SYNTHETIC Windfall',
    manaCost: '{6}{R}',
    typeLine: 'Sorcery',
    oracleText: 'You gain 1 life.',
  });
  const BEAST = creature('Beast', '', 6, 6, '{7}');

  const board = (unlocked: number[]) =>
    table([FOYER, IMPULSE, BIG, BEAST], (b) =>
      b
        .seat(0)
        .hand(IMPULSE.name)
        .battlefield(FOYER.name, { unlocked })
        .library(BIG.name, BEAST.name),
    );

  test('Warped Space: one spell a turn cast from exile for {0}, a sorcery as well as a creature', () => {
    const g = board([0, 1]);
    g.act(0).cast(IMPULSE.name, { pay: true });
    settle(g);
    g.act(0).cast(BIG.name, { alternative: 'energyGrant' });
    settle(g);
    g.expect.life(0, 41);
    expect(() => g.act(0).cast(BEAST.name, { alternative: 'energyGrant' })).toThrow();
    g.expect.invariants();
  });

  test('not while the door of Warped Space is locked', () => {
    const g = board([0]);
    g.act(0).cast(IMPULSE.name, { pay: true });
    settle(g);
    expect(() => g.act(0).cast(BIG.name, { alternative: 'energyGrant' })).toThrow();
  });
});

describe('Lurrus of the Dream-Den', () => {
  const LURRUS = real('Lurrus of the Dream-Den');
  const PUP = creature('Pup', '', 1, 1, '{1}');
  const PUP2 = creature('Second Pup', '', 1, 1, '{2}');
  const BEAR = creature('Bear', '', 3, 3, '{3}');
  const NOTE = made({
    name: 'SYNTHETIC Note',
    manaCost: '{1}',
    typeLine: 'Sorcery',
    oracleText: 'You gain 1 life.',
  });
  const board = (active = 0) =>
    table(
      [LURRUS, PUP, PUP2, BEAR, NOTE],
      (b) =>
        b
          .seat(0)
          .battlefield(LURRUS.name, 'Plains', 'Plains', 'Plains', 'Plains')
          .graveyard(PUP.name, PUP2.name, BEAR.name, NOTE.name),
      3,
      active,
    );

  test('once on its turn a permanent spell with mana value 2 or less is cast from the graveyard', () => {
    const g = board();
    expect(() => g.act(0).cast(BEAR.name, { pay: true })).toThrow();
    expect(() => g.act(0).cast(NOTE.name, { pay: true })).toThrow();
    g.act(0).cast(PUP.name, { pay: true });
    settle(g);
    g.expect.zone(PUP.name, 'battlefield');
    expect(() => g.act(0).cast(PUP2.name, { pay: true })).toThrow();
    g.expect.invariants();
  });
});

describe('Gandalf the White', () => {
  const GANDALF = real('Gandalf the White');
  const WATCHER = creature('Watcher', 'Whenever another creature enters, you gain 1 life.', 0, 4);
  const MOURNER = creature('Mourner', 'Whenever a creature dies, you gain 1 life.', 0, 4);
  const HERO = made({
    name: 'SYNTHETIC Hero',
    manaCost: '{0}',
    typeLine: 'Legendary Creature — Human',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const GOLEM = made({
    name: 'SYNTHETIC Golem',
    manaCost: '{0}',
    typeLine: 'Artifact Creature — Golem',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const PLAIN = creature('Plain', '', 1, 1);
  const PRIEST = creature('Priest', 'Whenever you sacrifice an artifact, you gain 1 life.', 0, 4);
  const BAUBLE = made({
    name: 'SYNTHETIC Bauble',
    manaCost: '{0}',
    typeLine: 'Artifact',
    oracleText: '{0}, Sacrifice SYNTHETIC Bauble: You gain 1 life.',
  });

  const board = (active: number) =>
    table(
      [GANDALF, WATCHER, MOURNER, HERO, GOLEM, PLAIN, ZAP],
      (b) => {
        const s = b
          .seat(0)
          .battlefield(GANDALF.name, WATCHER.name, MOURNER.name, 'Mountain')
          .hand(HERO.name, GOLEM.name, PLAIN.name, ZAP.name);
        return s.seat(1).battlefield(MOURNER.name);
      },
      3,
      active,
    );

  test('legendary and artifact spells have flash, others do not', () => {
    const g = board(1);
    g.act(1).pass();
    g.act(2).pass();
    expect(() => g.act(0).cast(PLAIN.name, { pay: true })).toThrow();
    g.act(0).cast(HERO.name, { pay: true });
    settle(g);
    g.expect.zone(HERO.name, 'battlefield');
  });

  test('its controller abilities trigger twice for a legendary or artifact creature entering', () => {
    const g = board(0);
    g.act(0).cast(HERO.name, { pay: true });
    settle(g);
    g.expect.life(0, 42);
    g.act(0).cast(GOLEM.name, { pay: true });
    settle(g);
    g.expect.life(0, 44);
    g.act(0).cast(PLAIN.name, { pay: true });
    settle(g);
    g.expect.life(0, 45);
    g.expect.invariants();
  });

  test("and leaving: a death of one doubles its controller's abilities, not another player's", () => {
    const g = board(0);
    g.act(0).cast(GOLEM.name, { pay: true });
    settle(g);
    g.act(0).cast(ZAP.name, { targets: [GOLEM.name], pay: true });
    settle(g);
    g.expect.life(0, 44);
    g.expect.life(1, 41);
  });

  test('a trigger on the sacrifice of an artifact is doubled: the artifact leaves (CR 603.2d)', () => {
    const g = table([GANDALF, PRIEST, BAUBLE], (b) =>
      b.seat(0).battlefield(GANDALF.name, PRIEST.name, BAUBLE.name),
    );
    g.act(0).activate(BAUBLE.name, { pay: true });
    settle(g);
    // Two triggers and the ability's own life.
    g.expect.life(0, 43);
  });

  test('a creature that is neither is not doubled as it dies', () => {
    const g = board(0);
    g.act(0).cast(PLAIN.name, { pay: true });
    settle(g);
    g.act(0).cast(ZAP.name, { targets: [PLAIN.name], pay: true });
    settle(g);
    g.expect.life(0, 42);
  });
});

describe('Mnemonic Betrayal', () => {
  const BETRAYAL = real('Mnemonic Betrayal');
  const BEAR = creature('Bear', '', 2, 2, '{1}{G}');
  const OGRE = creature('Ogre', '', 3, 3, '{2}{R}');
  const OWN = creature('Own', '', 1, 1);

  const board = () =>
    table(
      [BETRAYAL, BEAR, OGRE, OWN],
      (b) =>
        b
          .seat(0)
          .hand(BETRAYAL.name)
          .graveyard(OWN.name)
          .battlefield('Island', 'Swamp', 'Swamp', 'Plains', 'Plains')
          .seat(1)
          .graveyard(BEAR.name)
          .seat(2)
          .graveyard(OGRE.name, 'Plains'),
      3,
    );

  test("exiles the opponents' graveyards, lets the caster cast from them with any mana, and returns the rest", () => {
    const g = board();
    g.act(0).cast(BETRAYAL.name, { pay: true });
    settle(g);
    expect(zoneNames(g, g.state.seats[0]?.graveyard ?? [])).toEqual([OWN.name]);
    expect(g.state.seats[1]?.graveyard).toEqual([]);
    expect(g.state.seats[2]?.graveyard).toEqual([]);
    g.expect.zone(BETRAYAL.name, 'exile');
    g.act(0).cast({ name: BEAR.name, seat: 1 }, { pay: true });
    settle(g);
    g.expect.zone(BEAR.name, 'battlefield');
    g.advanceTo('end');
    // One delayed ability for all the cards, never one each to be ordered.
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    expect(zoneNames(g, g.state.seats[2]?.graveyard ?? []).sort()).toEqual(['Plains', OGRE.name]);
    expect(g.state.seats[1]?.graveyard).toEqual([]);
    g.expect.invariants();
  });
});
