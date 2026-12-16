// Upgrades Unleashed (Neon Dynasty Commander), counters group: the four real cards of the golden corpus read through the grammar with no override and played with the scenario DSL
// (three seats where opponents matter). Pins: CR 122.1 / 122.6 / 614.12 (a permanent enters with counters counted as it enters, without itself), CR 701.15a / 701.15d (goad; a creature the
// same player already goaded is not goaded again), CR 303.4e (an Aura's controller is separate from the enchanted creature's), CR 700.2 (a modal trigger chooses its modes as it is put on the
// stack; a mode with a condition checks it as the mode resolves), CR 301.5 / 303.4 (equipped, enchanted).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Island');
const BEARS = 'Grizzly Bears';

describe('Ascendant Acolyte: "enters with a +1/+1 counter on it for each +1/+1 counter among other creatures you control"', () => {
  const ACOLYTE = real('Ascendant Acolyte');
  const build = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(ACOLYTE)
      .seat(0)
      .hand(ACOLYTE.name)
      .pool('CCCCG')
      .battlefield(BEARS, { counters: { '+1/+1': 2, charge: 5 } })
      .battlefield(BEARS, { counters: { '+1/+1': 1 } })
      .seat(1)
      .battlefield(BEARS, { counters: { '+1/+1': 4 } });
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([2, 3] as const)(
    '%i seats: counts only +1/+1 counters on your own other creatures',
    (seats) => {
      const g = build(seats);
      g.act(0).cast(ACOLYTE.name, { pay: true });
      g.passAll();
      g.expect.counters(ACOLYTE.name, { '+1/+1': 3 });
      g.expect.invariants();
    },
  );

  test('with no counters among your other creatures it enters with none', () => {
    const g = scenario()
      .define(ACOLYTE)
      .seat(0)
      .hand(ACOLYTE.name)
      .pool('CCCCG')
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(ACOLYTE.name, { pay: true });
    g.passAll();
    g.expect.counters(ACOLYTE.name, {});
  });

  test('its upkeep trigger doubles the +1/+1 counters on it', () => {
    const g = scenario()
      .define(ACOLYTE)
      .seat(0)
      .battlefield(ACOLYTE.name, { counters: { '+1/+1': 3 } })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.counters(ACOLYTE.name, { '+1/+1': 6 });
  });
});

describe('Ulasht, the Hate Seed: "a +1/+1 counter for each other red creature you control and a +1/+1 counter for each other green creature you control"', () => {
  const ULASHT = real('Ulasht, the Hate Seed');
  const red = parsed('SYNTHETIC Red Bear', 'Creature — Bear', '', {
    manaCost: '{R}',
    colors: ['R'],
    power: '2',
    toughness: '2',
  });
  const green = parsed('SYNTHETIC Green Bear', 'Creature — Bear', '', {
    manaCost: '{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  });
  const both = parsed('SYNTHETIC Gruul Bear', 'Creature — Bear', '', {
    manaCost: '{R}{G}',
    colors: ['R', 'G'],
    power: '2',
    toughness: '2',
  });

  const build = (...others: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(ULASHT)
      .define(red)
      .define(green)
      .define(both)
      .seat(0)
      .hand(ULASHT.name)
      .pool('CCRG');
    for (const name of others) b.seat(0).battlefield(name);
    b.seat(1).battlefield(red.name).battlefield(green.name);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const enterCounters = (...others: readonly string[]) => {
    const g = build(...others);
    g.act(0).cast(ULASHT.name, { pay: true });
    g.passAll();
    return g;
  };

  test('two red and one green creature of yours: three counters; an opponent creatures do not count', () => {
    enterCounters(red.name, red.name, green.name).expect.counters(ULASHT.name, { '+1/+1': 3 });
  });

  test('a red-and-green creature counts for each of the two counts (two counters)', () => {
    enterCounters(both.name).expect.counters(ULASHT.name, { '+1/+1': 2 });
  });

  test('no other red or green creature: no counters', () => {
    enterCounters().expect.counters(ULASHT.name, {});
  });

  test('{1}, remove a counter: the modal ability can deal 1 damage to a creature', () => {
    const g = scenario({ seats: 3 })
      .define(ULASHT)
      .seat(0)
      .battlefield(ULASHT.name, { counters: { '+1/+1': 2 } })
      .battlefield('Island')
      .seat(1)
      .battlefield(BEARS, { label: 'bears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(ULASHT.name, { modes: [0], targets: [{ name: BEARS }], pay: true });
    g.passAll();
    g.expect.counters(ULASHT.name, { '+1/+1': 1 });
    expect(g.state.objects[g.id({ name: BEARS })]?.damage).toBe(1);
    g.expect.invariants();
  });
});

describe('Kaima, the Fractured Calm: "goad each creature your opponents control that\'s enchanted by an Aura you control"', () => {
  const KAIMA = real('Kaima, the Fractured Calm');
  const AURA = parsed('SYNTHETIC Plain Aura', 'Enchantment — Aura', 'Enchant creature');
  const build = (mine: readonly (1 | 2)[], theirs: readonly (1 | 2)[] = []) => {
    const b = scenario({ seats: 3 })
      .define(KAIMA)
      .define(AURA)
      .seat(0)
      .battlefield(KAIMA.name)
      .seat(1)
      .battlefield(BEARS, { label: 'bears1' })
      .seat(2)
      .battlefield(BEARS, { label: 'bears2' });
    for (const s of mine) b.seat(0).battlefield(AURA.name, { attachedTo: `bears${s}` });
    for (const s of theirs) b.seat(s).battlefield(AURA.name, { attachedTo: `bears${s}` });
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    const g = b.at('postcombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('end');
    g.passAll();
    return g;
  };

  test('each opponent’s creature enchanted by my Aura is goaded, and Kaima gets a counter for each', () => {
    const g = build([1, 2]);
    g.expect.counters(KAIMA.name, { '+1/+1': 2 });
    const goaded = getView(g.state, 0).battlefield.filter(
      (o) => o.name === BEARS && o.goadedBy?.includes(0),
    );
    expect(goaded).toHaveLength(2);
    g.expect.invariants();
  });

  test('a creature enchanted only by its own controller’s Aura is not goaded or counted (CR 303.4e)', () => {
    build([1], [2]).expect.counters(KAIMA.name, { '+1/+1': 1 });
  });

  test('no enchanted creature: no counter', () => {
    build([]).expect.counters(KAIMA.name, {});
  });
});

describe('Concord with the Kami: "choose one or more" with conditional modes', () => {
  const CONCORD = real('Concord with the Kami');
  const AURA = parsed('SYNTHETIC Plain Aura', 'Enchantment — Aura', 'Enchant creature');
  const EQUIPMENT = parsed('SYNTHETIC Plain Equipment', 'Artifact — Equipment', 'Equip {1}', {
    manaCost: '{1}',
  });
  const build = (opts: { aura: boolean; equipment: boolean; counter: boolean }) => {
    const b = scenario({ seats: 3 })
      .define(CONCORD)
      .define(AURA)
      .define(EQUIPMENT)
      .seat(0)
      .battlefield(CONCORD.name)
      .battlefield(BEARS, { label: 'bear', ...(opts.counter ? { counters: { '+1/+1': 1 } } : {}) });
    if (opts.aura) b.seat(0).battlefield(AURA.name, { attachedTo: 'bear' });
    if (opts.equipment) b.seat(0).battlefield(EQUIPMENT.name, { attachedTo: 'bear' });
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    const g = b.at('postcombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('end');
    return g;
  };
  const spirits = (g: ReturnType<typeof build>) =>
    g.find({ name: 'Spirit', zone: 'battlefield', seat: 0 }).length;

  test('all three modes with an enchanted and an equipped creature: counter, a card, a Spirit', () => {
    const g = build({ aura: true, equipment: true, counter: true });
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).chooseModes(0, 1, 2);
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
    g.expect.handSize(0, handBefore + 1);
    expect(spirits(g)).toBe(1);
    g.expect.invariants();
  });

  test('without an enchanted or equipped creature the conditional modes do nothing', () => {
    const g = build({ aura: false, equipment: false, counter: true });
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).chooseModes(1, 2);
    g.passAll();
    g.expect.handSize(0, handBefore);
    expect(spirits(g)).toBe(0);
  });

  test('one mode alone is enough: only the counter, no other mode runs', () => {
    const g = build({ aura: true, equipment: true, counter: true });
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
    g.expect.handSize(0, handBefore);
    expect(spirits(g)).toBe(0);
  });
});
