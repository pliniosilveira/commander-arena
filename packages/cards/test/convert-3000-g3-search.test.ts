// Top 3,000 group 3: library searches. Each card is the real text of the golden corpus, played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const relic = spell('Relic', '', '{1}', 'Artifact');

/** Passes and answers the searches and discards until the stack is empty. */
function run(g: ReturnType<typeof table>, find: string): void {
  for (let i = 0; i < 100; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(find);
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
}

describe('Reckless Handling', () => {
  const HANDLING = real('Reckless Handling');

  test('the artifact found is discarded at random when it is the only card, and 2 damage hits each opponent (CR 701.23, 701.9, 701.24)', () => {
    const g = table(
      [HANDLING, relic],
      (s) =>
        s
          .seat(0)
          .battlefield('Mountain', 'Mountain')
          .hand(HANDLING.name)
          .library(relic.name, 'Forest'),
      4,
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, relic.name);
    g.expect.zone(relic.name, 'graveyard');
    for (const seat of [1, 2, 3]) g.expect.life(seat, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a nonartifact card discarded deals no damage', () => {
    const g = table([HANDLING], (s) =>
      s.seat(0).battlefield('Mountain', 'Mountain').hand(HANDLING.name).library('Forest'),
    );
    g.act(0).cast(HANDLING.name, { pay: true });
    run(g, 'Forest');
    for (const seat of [1, 2]) g.expect.life(seat, 40);
  });
});

describe('Beseech the Queen', () => {
  const BESEECH = real('Beseech the Queen');
  const cheap = creature('Cheap', '', 1, 1, '{2}');
  const dear = creature('Dear', '', 1, 1, '{3}');
  const huge = creature('Huge', '', 1, 1, '{4}');

  test('finds only a card with mana value at most the number of lands you control (CR 202.3, 107.4e)', () => {
    const g = table(
      [BESEECH, cheap, dear],
      (s) =>
        s
          .seat(0)
          .battlefield('Swamp', 'Swamp')
          .hand(BESEECH.name)
          .library(cheap.name, dear.name, 'Forest'),
      4,
    );
    // {2/B}{2/B}{2/B}: two Swamps pay two of the hybrid symbols with black; the third needs two generic.
    expect(() => g.act(0).cast(BESEECH.name, { pay: true })).toThrow();
  });

  test('offers the cards within the limit and puts the one found into the hand', () => {
    const g = table(
      [BESEECH, cheap, dear, huge],
      (s) =>
        s
          .seat(0)
          .battlefield('Swamp', 'Swamp', 'Swamp')
          .hand(BESEECH.name)
          .library(cheap.name, dear.name, huge.name, 'Forest'),
      3,
    );
    g.act(0).cast(BESEECH.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect([...new Set(zoneNames(g, d.legal ?? []))].sort()).toEqual([
      'Forest',
      'Plains',
      'SYNTHETIC Cheap',
      'SYNTHETIC Dear',
    ]);
    g.act(0).chooseCards(dear.name);
    g.expect.zone(dear.name, 'hand');
    g.expect.invariants();
  });
});

describe('Heaped Harvest', () => {
  const HARVEST = real('Heaped Harvest');

  test('searches as it enters and again as it is sacrificed for life (CR 603.6a, 701.21a)', () => {
    const g = table(
      [HARVEST],
      (s) =>
        s
          .seat(0)
          .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
          .hand(HARVEST.name)
          .library('Mountain', 'Island'),
      4,
    );
    const find = ['Mountain', 'Island'];
    const run = () => {
      for (let i = 0; i < 100; i += 1) {
        const d = g.state.pending;
        if (d?.kind === 'confirmOptional') g.act(d.seat).accept();
        else if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(find.shift() as string);
        else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
        else return;
      }
    };
    g.act(0).cast(HARVEST.name, { pay: true });
    run();
    g.expect.zone('Mountain', 'battlefield');
    g.act(0).activate(HARVEST.name).pay();
    run();
    g.expect.life(0, 43);
    g.expect.zone('Island', 'battlefield');
    g.expect.invariants();
  });
});

describe('Gathering Stone', () => {
  const STONE = real('Gathering Stone');
  const elf = made({
    name: 'SYNTHETIC Elf',
    manaCost: '{3}',
    typeLine: 'Creature — Elf',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const board = (...library: string[]) => {
    let builder = scenario({ seats: 4 }).define(STONE).define(elf);
    for (let i = 1; i < 4; i += 1) builder = builder.seat(i).library('Plains', 'Plains');
    const g = builder
      .seat(0)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .hand(STONE.name)
      .library(...library)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(STONE.name, { pay: true });
    for (let i = 0; i < 20; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'chooseOption') g.act(d.seat).chooseOption('Elf');
      else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
      else return g;
    }
    return g;
  };

  test('a card of the chosen type may be revealed and put into the hand (CR 607.2d)', () => {
    const g = board(elf.name, 'Forest');
    g.act(0).chooseCards(elf.name);
    g.expect.zone(elf.name, 'hand');
    g.expect.invariants();
  });

  test('the card not taken may be put into the graveyard (CR 608.2d)', () => {
    const g = board(elf.name, 'Forest');
    g.act(0).chooseCards();
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' && d.toGraveyard).toBe(true);
    g.act(0).chooseCards(elf.name);
    g.expect.zone(elf.name, 'graveyard');
    g.expect.invariants();
  });

  test('a card of another type is only offered to the graveyard, and may stay on top', () => {
    const g = board('Forest', elf.name);
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' && d.toGraveyard).toBe(true);
    g.act(0).chooseCards();
    g.expect.zone('Forest', 'library');
    g.expect.invariants();
  });
});

describe('Jodah, the Unifier', () => {
  const JODAH = real('Jodah, the Unifier');
  const legend = (name: string, manaCost: string) =>
    made({
      name: `SYNTHETIC ${name}`,
      manaCost,
      typeLine: 'Legendary Creature — Beast',
      oracleText: '',
      power: '1',
      toughness: '1',
    });
  const big = legend('Big Legend', '{3}');
  const same = legend('Same Legend', '{3}');
  const small = legend('Small Legend', '{2}');
  const plain = creature('Plain', '', 1, 1, '{1}');
  const board = () => {
    let builder = scenario({ seats: 4 });
    for (const card of [JODAH, big, same, small, plain]) builder = builder.define(card);
    for (let i = 1; i < 4; i += 1) builder = builder.seat(i).library('Plains', 'Plains');
    const g = builder
      .seat(0)
      .battlefield(JODAH.name, 'Forest', 'Forest', 'Forest')
      .hand(big.name)
      .library('Plains', same.name, plain.name, small.name, 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(big.name, { pay: true });
    for (let i = 0; i < 20 && g.state.pending?.kind === 'priority'; i += 1) {
      const d = g.state.pending;
      g.act(d.seat).pass();
    }
    return g;
  };

  test('exiles until a legendary nonland card with lesser mana value, and may cast it (CR 202.3, 608.2g)', () => {
    const g = board();
    const d = g.state.pending;
    expect(d?.kind).toBe('confirmOptional');
    g.act(0).accept();
    settle(g);
    g.expect.zone(small.name, 'battlefield');
    g.expect.zone(big.name, 'battlefield');
    g.expect.zone(same.name, 'library');
    g.expect.zone(plain.name, 'library');
    g.expect.invariants();
  });

  test('a card not cast stays in exile and the others go to the bottom (CR 401.4)', () => {
    const g = board();
    g.act(0).decline();
    settle(g);
    g.expect.zone(small.name, 'exile');
    g.expect.zone(same.name, 'library');
    expect(g.state.seats[0]?.library.length).toBe(4);
    g.expect.invariants();
  });

  test('each legendary creature gets +X/+X for the legendary creatures you control', () => {
    const g = board();
    g.act(0).accept();
    settle(g);
    g.expect.pt(JODAH.name, 8, 8);
    g.expect.pt(small.name, 4, 4);
  });
});

describe('Powerbalance', () => {
  const POWERBALANCE = real('Powerbalance');
  const theirs = spell('Instant', 'You gain 1 life.', '{1}{R}');
  const match = creature('Match', '', 2, 2, '{2}');
  const other = creature('Other', '', 3, 3, '{3}');
  const board = (top: typeof match) =>
    scenario({ seats: 3 })
      .define(POWERBALANCE)
      .define(theirs)
      .define(match)
      .define(other)
      .seat(0)
      .battlefield(POWERBALANCE.name)
      .library(top.name, 'Plains')
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .hand(theirs.name)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  const castAndReveal = (top: typeof match) => {
    const g = board(top);
    g.act(1).cast(theirs.name, { pay: true });
    for (let i = 0; i < 10 && g.state.pending?.kind === 'priority'; i += 1) {
      g.act(g.state.pending.seat).pass();
    }
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
    g.act(0).accept();
    return g;
  };

  test('a card of the same mana value may be cast without paying, during the resolution (CR 608.2g)', () => {
    const g = castAndReveal(match);
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
    g.act(0).accept();
    settle(g);
    g.expect.zone(match.name, 'battlefield');
    g.expect.invariants();
  });

  test('declining the cast leaves the card on top (CR 401.4)', () => {
    const g = castAndReveal(match);
    g.act(0).decline();
    settle(g);
    expect(zoneNames(g, g.state.seats[0]?.library ?? [])[0]).toBe(match.name);
  });

  test('a card of another mana value stays on top, with no question', () => {
    const g = castAndReveal(other);
    settle(g);
    g.expect.zone(other.name, 'library');
    expect(zoneNames(g, g.state.seats[0]?.library ?? [])[0]).toBe(other.name);
    g.expect.invariants();
  });
});

describe("Urza's Bauble", () => {
  const BAUBLE = real("Urza's Bauble");
  const secret = creature('Secret', '', 2, 2, '{2}');
  const board = () =>
    scenario({ seats: 3 })
      .define(BAUBLE)
      .define(secret)
      .seat(0)
      .battlefield(BAUBLE.name)
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .seat(2)
      .hand(secret.name)
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the controller looks at a card at random of the hand targeted, then draws at the next upkeep (CR 402.3, 603.7)', () => {
    const g = board();
    g.act(0).activate(BAUBLE.name, { targets: [{ player: 2 }] });
    for (let i = 0; i < 10 && g.state.pending?.kind === 'priority'; i += 1) {
      g.act(g.state.pending.seat).pass();
    }
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'chooseCards', seat: 0, min: 0, max: 0, lookOnly: true });
    if (d?.kind !== 'chooseCards') return;
    expect(zoneNames(g, d.looked ?? [])).toEqual([secret.name]);
    g.act(0).chooseCards();
    g.expect.zone(secret.name, 'hand', { seat: 2 });
    g.expect.handSize(0, 0);
    for (let i = 0; i < 30 && g.state.turn.number === 3; i += 1) {
      const p = g.state.pending;
      if (p?.kind !== 'priority') break;
      g.act(p.seat).pass();
    }
    for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1) {
      g.act(g.state.pending.seat).pass();
    }
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });
});

describe('Eclipsed Realms', () => {
  const REALMS = real('Eclipsed Realms');
  const kin = (name: string, subtype: string, oracleText = '') =>
    made({
      name: `SYNTHETIC ${name}`,
      manaCost: '{G}',
      typeLine: `Creature — ${subtype}`,
      oracleText,
      power: '1',
      toughness: '1',
    });
  const elf = kin('Elf', 'Elf');
  const goblin = kin('Goblin', 'Goblin');
  const worker = kin('Worker', 'Elf', '{G}: You gain 1 life.');
  const gob = kin('Gob Worker', 'Goblin', '{G}: You gain 1 life.');
  const board = () => {
    const g = scenario({ seats: 3 })
      .define(REALMS)
      .define(elf)
      .define(goblin)
      .define(worker)
      .define(gob)
      .seat(0)
      .hand(REALMS.name, elf.name, goblin.name)
      .battlefield(worker.name, gob.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).playLand(REALMS.name);
    g.act(0).chooseOption('Elf');
    return g;
  };
  const castable = (g: ReturnType<typeof board>, name: string) => {
    try {
      g.act(0).cast(name, { pay: true });
      return true;
    } catch {
      return false;
    }
  };

  test('its colored mana casts a spell of the chosen type and no other (CR 106.6, 607.2d)', () => {
    expect(castable(board(), elf.name)).toBe(true);
    expect(castable(board(), goblin.name)).toBe(false);
  });

  test('its colored mana activates an ability of a source of the chosen type only', () => {
    const g = board();
    g.act(0).activate(worker.name).pay();
    g.passAll();
    g.expect.life(0, 41);
    expect(() => board().act(0).activate(gob.name).pay()).toThrow();
  });
});

describe('Cloudstone Curio', () => {
  const CURIO = real('Cloudstone Curio');
  const newcomer = creature('Newcomer', '', 2, 2, '{G}');
  const old = creature('Old', '', 2, 2, '{G}');
  const theirs = creature('Theirs', '', 2, 2, '{G}');
  const charm = made({
    name: 'SYNTHETIC Charm',
    manaCost: '{1}',
    typeLine: 'Enchantment',
    oracleText: '',
  });
  const enter = () => {
    const g = scenario({ seats: 3 })
      .define(CURIO)
      .define(newcomer)
      .define(old)
      .define(theirs)
      .define(charm)
      .seat(0)
      .battlefield(CURIO.name, old.name, charm.name, 'Forest')
      .hand(newcomer.name)
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield(theirs.name)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(newcomer.name, { pay: true });
    for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1) {
      g.act(g.state.pending.seat).pass();
    }
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', seat: 0 });
    return g;
  };

  test('returns another permanent you control that shares a permanent type, not the one that entered (CR 110.4, 608.2d)', () => {
    const g = enter();
    g.act(0).accept();
    settle(g);
    g.expect.zone(old.name, 'hand', { seat: 0 });
    g.expect.zone(newcomer.name, 'battlefield');
    g.expect.zone(charm.name, 'battlefield');
    g.expect.zone(theirs.name, 'battlefield');
    g.expect.invariants();
  });

  test('declining returns nothing', () => {
    const g = enter();
    g.act(0).decline();
    settle(g);
    g.expect.zone(old.name, 'battlefield');
  });
});
