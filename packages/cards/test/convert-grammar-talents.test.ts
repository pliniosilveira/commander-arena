// Auras that enchant a planeswalker (issue 1209, Commodore Guff deck: Rowan's Talent, Teferi's Talent): a loyalty ability given to the enchanted planeswalker, the copy of each loyalty
// ability of it that its controller activates, and a loyalty counter put on it for each card drawn. Rowan's Talent is the real card of the golden corpus; the planeswalker and the
// draw Aura are SYNTHETIC (the Aura has the wording of Teferi's Talent's last line). Played through applyAction at tables of three.
// Pins: CR 303.4b (enchanted permanent), 606.3 (one loyalty ability of a permanent a turn, its own or a granted one), 613.1f (an ability given by a static ability), 707.10 and
// 707.10c (a copy of an ability, new targets), 602.2b and 118.3 (the cost is paid on activation, so a copy, which is not activated, pays nothing), 121.2 (drawing a card).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const valid = (def: CardDefinition): CardDefinition => {
  expect(validateCard(def), def.name).toEqual([]);
  return def;
};

const ROWAN = valid(real("Rowan's Talent"));
/** Two loyalty abilities of its own, so the one Rowan's Talent gives is ability 2. */
const WALKER = valid(
  parsed(
    'SYNTHETIC Talent Walker',
    'Legendary Planeswalker — Rowan',
    '+1: You gain 1 life.\n−1: Target player loses 2 life.',
    { manaCost: '{2}', loyalty: '4' },
  ),
);
const OTHER_WALKER = valid(
  parsed('SYNTHETIC Bare Walker', 'Legendary Planeswalker — Will', '+1: You gain 1 life.', {
    manaCost: '{2}',
    loyalty: '4',
  }),
);
const DRAW_AURA = valid(
  parsed(
    'SYNTHETIC Studious Talent',
    'Enchantment — Aura',
    'Enchant planeswalker\nWhenever you draw a card, put a loyalty counter on enchanted planeswalker.',
    { manaCost: '{3}{U}{U}' },
  ),
);
const BEARS = 'Grizzly Bears';
const DIVINATION = 'Divination';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

/** Seat 0 has the walker enchanted by `aura`, a Grizzly Bears and another walker; seats 1 and 2 have a Bears each. */
const table = (aura: string) =>
  scenario({ seats: 3 })
    .define(ROWAN)
    .define(WALKER)
    .define(OTHER_WALKER)
    .define(DRAW_AURA)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(WALKER.name, OTHER_WALKER.name, BEARS, 'Island', 'Island', 'Island')
    .battlefield(aura, { attachedTo: WALKER.name })
    .hand(DIVINATION)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, 'Island', 'Island', 'Island')
    .hand(DIVINATION)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0, turn: 3 });

const bears = (seat: number) => ({ name: BEARS, zone: 'battlefield' as const, seat });

describe("Rowan's Talent", () => {
  test('the enchanted planeswalker is given the [+1] (CR 613.1f), and the copy trigger is a loyalty ability of the enchanted planeswalker', () => {
    const [, grant, copy] = ROWAN.faces[0]?.abilities ?? [];
    expect(grant).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached', types: ['planeswalker'] },
        ability: { kind: 'activated', cost: [{ kind: 'loyalty', change: 1 }] },
      },
    });
    expect(copy).toEqual({
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'you', loyalty: true, ofAttached: true },
      effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
    });
  });

  test('the granted [+1] is activated, adds one loyalty, and it and its copy each pump a creature (CR 707.10c)', () => {
    const g = table(ROWAN.name).build();
    const mine = bears(0);
    const theirs = bears(1);
    g.act(0).activate(WALKER.name, { ability: 2, targets: [mine] });
    g.expect.counters(WALKER.name, { loyalty: 5 });
    g.passAll();
    // The copy trigger resolves: the copy may be aimed at another creature.
    g.act(0).chooseTargets(theirs);
    g.passAll();
    g.expect.counters(WALKER.name, { loyalty: 5 });
    g.expect.pt(mine, 4, 2);
    g.expect.pt(theirs, 4, 2);
    g.expect.derived(mine, { keywords: ['firstStrike', 'trample'] });
    g.expect.derived(theirs, { keywords: ['firstStrike', 'trample'] });
    g.expect.invariants();
  });

  test("a copy of the walker's own targeted ability may choose a new player, and removes no loyalty (ruling 2023-04-14)", () => {
    const g = table(ROWAN.name).build();
    g.act(0).activate(WALKER.name, { ability: 1, targets: [{ player: 1 }] });
    g.expect.counters(WALKER.name, { loyalty: 3 });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.life(0, 40);
    g.expect.counters(WALKER.name, { loyalty: 3 });
  });

  test('the copy may keep the target', () => {
    const g = table(ROWAN.name).build();
    g.act(0).activate(WALKER.name, { ability: 1, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 36);
    g.expect.life(2, 40);
  });

  test('an untargeted ability is copied too: two life', () => {
    const g = table(ROWAN.name).build();
    g.act(0).activate(WALKER.name, { ability: 0 });
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(WALKER.name, { loyalty: 5 });
  });

  test('one loyalty ability of the walker a turn, its own or the granted one (CR 606.3, ruling 2023-04-14)', () => {
    const g = table(ROWAN.name).build();
    g.act(0).activate(WALKER.name, { ability: 2, targets: [] });
    g.passAll();
    for (const ability of [0, 1, 2]) {
      expect(g.act(0).try.activate(WALKER.name, { ability }).ok).toBe(false);
    }
    const h = table(ROWAN.name).build();
    h.act(0).activate(WALKER.name, { ability: 0 });
    h.passAll();
    expect(h.act(0).try.activate(WALKER.name, { ability: 2 }).ok).toBe(false);
  });

  test('another planeswalker is neither given the ability nor copied', () => {
    const g = table(ROWAN.name).build();
    expect(() => g.act(0).try.activate(OTHER_WALKER.name, { ability: 1 })).toThrow(
      'no activated ability #1',
    );
    g.act(0).activate(OTHER_WALKER.name, { ability: 0 });
    g.expect.stack([`${OTHER_WALKER.name} (ability)`]);
  });
});

describe('Whenever you draw a card, put a loyalty counter on enchanted planeswalker.', () => {
  test('each card its controller draws adds one loyalty counter (CR 121.2)', () => {
    const g = table(DRAW_AURA.name).build();
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.passAll();
    g.passAll();
    g.expect.counters(WALKER.name, { loyalty: 6 });
    g.expect.counters(OTHER_WALKER.name, { loyalty: 4 });
  });

  test("an opponent's draw adds none", () => {
    const g = table(DRAW_AURA.name).at('precombatMain', { active: 1, turn: 3 }).build();
    g.act(1).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.counters(WALKER.name, { loyalty: 4 });
  });
});

describe("Teferi's Talent", () => {
  const TEFERIS = valid(real("Teferi's Talent"));

  test('the enchanted planeswalker is given a [−12] that makes the instant-speed loyalty emblem, and draws add loyalty', () => {
    const [, grant, draw] = TEFERIS.faces[0]?.abilities ?? [];
    expect(grant).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached', types: ['planeswalker'] },
        ability: {
          kind: 'activated',
          cost: [{ kind: 'loyalty', change: -12 }],
          effect: { kind: 'createEmblem', abilities: [{ kind: 'static' }] },
        },
      },
    });
    expect(draw).toMatchObject({ kind: 'triggered', trigger: { kind: 'drawn' } });
  });

  test("the granted [−12] gives the emblem: the other walker is activated on an opponent's turn (CR 114.4, 606.3)", () => {
    const g = scenario({ seats: 3 })
      .define(TEFERIS)
      .define(WALKER)
      .define(OTHER_WALKER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(WALKER.name, { counters: { loyalty: 12 } })
      .battlefield(TEFERIS.name, { attachedTo: WALKER.name })
      .battlefield(OTHER_WALKER.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(WALKER.name, { ability: 2 });
    g.passAll();
    // The walker left with 0 loyalty (CR 704.5i); the emblem stays.
    g.expect.zone(WALKER.name, 'graveyard', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(OTHER_WALKER.name, { ability: 0 });
    g.passAll();
    g.expect.counters(OTHER_WALKER.name, { loyalty: 5 });
    g.expect.invariants();
  });
});
