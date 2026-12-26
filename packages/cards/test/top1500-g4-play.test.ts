// Top 1,500 cards, group 4: the REAL Oracle texts (golden.jsonl) through the grammar with no override, played through applyAction.
// Pins: CR 608.2c (instructions in order, what "that many" counts), 101.4 (APNAP), 701.9a (discard), 121.1 (draw).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const size = (g: ScenarioGame, seat: number, zone: 'hand' | 'graveyard' | 'library'): number =>
  g.state.seats[seat]?.[zone].length ?? -1;

/** Passes priority until the stack is empty or a decision that is not priority is pending. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

describe('Dark Deal', () => {
  test('each player draws one fewer than they discarded, never fewer than none', () => {
    const card = real('Dark Deal');
    const g = scenario({ seats: 4 })
      .define(card)
      .seat(0)
      .hand(card.name, 'Forest', 'Forest', 'Forest')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...LIBRARY)
      .seat(1)
      .hand('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .library(...LIBRARY)
      .seat(2)
      .hand('Forest')
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(card.name).pay();
    settle(g);
    expect([0, 1, 2, 3].map((s) => size(g, s, 'hand'))).toEqual([2, 4, 0, 0]);
    expect([1, 2, 3].map((s) => size(g, s, 'graveyard'))).toEqual([5, 1, 0]);
  });
});

describe('Peer into the Abyss', () => {
  test('rounds the cards drawn and the life lost up', () => {
    const card = real('Peer into the Abyss');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...LIBRARY)
      .seat(2)
      .life(7)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(card.name, { targets: [{ player: 2 }] })
      .pay();
    settle(g);
    expect(size(g, 2, 'hand')).toBe(3);
    expect(size(g, 2, 'library')).toBe(2);
    g.expect.life(2, 3);
    g.expect.life(0, 40);
  });
});

describe('Shatterskull Smashing', () => {
  const lands = Array.from({ length: 8 }, () => 'Mountain');
  const game = () => {
    const card = real('Shatterskull Smashing // Shatterskull, the Hammer Pass');
    // SYNTHETIC: a body big enough to survive the damage, so that the shares are seen on it.
    const wall = importCard(
      syntheticCard({
        name: 'SYNTHETIC Wall',
        manaCost: '{3}',
        typeLine: 'Creature — Wall',
        oracleText: '',
        power: '0',
        toughness: '20',
      }),
      undefined,
      NO_OVERRIDES,
    ).definition;
    const g = scenario({ seats: 3 })
      .define(card)
      .define(wall)
      .seat(0)
      .hand(card.name)
      .battlefield(...lands)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(wall.name, { label: 'a' })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(wall.name, { label: 'b' })
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    return { g, card };
  };
  const damage = (g: ScenarioGame, label: string): number => g.object(label).damage;

  test('below 6, X is divided as it is', () => {
    const { g, card } = game();
    g.act(0)
      .cast(card.name, { x: 5, targets: ['a', 'b'], divide: [3, 2] })
      .pay();
    settle(g);
    expect([damage(g, 'a'), damage(g, 'b')]).toEqual([3, 2]);
  });

  test('at 6 or more, twice X is divided', () => {
    const short = game();
    expect(() =>
      short.g.act(0).cast(short.card.name, { x: 6, targets: ['a', 'b'], divide: [3, 3] }),
    ).toThrow(/12/);
    const { g, card } = game();
    g.act(0)
      .cast(card.name, { x: 6, targets: ['a', 'b'], divide: [11, 1] })
      .pay();
    settle(g);
    expect([damage(g, 'a'), damage(g, 'b')]).toEqual([11, 1]);
  });
});

describe('Bonehoard Dracosaur', () => {
  const tokens = (g: ScenarioGame): string[] =>
    g.state.battlefield
      .map((id) => g.state.objects[id]?.token?.characteristics.name ?? 'Bonehoard Dracosaur')
      .filter((name) => name !== 'Bonehoard Dracosaur')
      .sort();
  test.each([
    [['Plains', 'Mountain'], ['Dinosaur']],
    [
      ['Plains', 'Lightning Bolt'],
      ['Dinosaur', 'Treasure'],
    ],
    [
      ['Lightning Bolt', 'Plains'],
      ['Dinosaur', 'Treasure'],
    ],
    [['Lightning Bolt', 'Lightning Bolt'], ['Treasure']],
  ])('exiling %j makes %j, and the cards may be played this turn', (top, made) => {
    const card = real('Bonehoard Dracosaur');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .library(...top, ...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    settle(g);
    expect(tokens(g)).toEqual(made);
    expect(g.state.exile.length).toBe(2);
  });
});

describe('Ad Nauseam', () => {
  const game = (top: readonly string[], life: number) => {
    const card = real('Ad Nauseam');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .life(life)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...top, ...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(card.name).pay();
    settle(g);
    return g;
  };

  test('takes a card and loses life as often as the controller likes', () => {
    const g = game(['Grizzly Bears', 'Plains', 'Lightning Bolt'], 40);
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.expect.life(0, 38);
    g.act(0).accept();
    g.expect.life(0, 38);
    g.act(0).accept();
    g.expect.life(0, 37);
    g.act(0).decline();
    expect(size(g, 0, 'hand')).toBe(3);
    expect(g.state.stack.length).toBe(0);
  });

  test('may go on below 0 life and loses as the spell is done', () => {
    const g = game(['Grizzly Bears', 'Grizzly Bears'], 2);
    g.act(0).accept();
    expect(g.state.seats[0]?.life).toBe(-2);
    expect(g.state.seats[0]?.hasLost).toBe(false);
    g.act(0).decline();
    expect(g.state.seats[0]?.hasLost).toBe(true);
  });
});

describe('Hedge Shredder', () => {
  const game = (library: readonly string[]) => {
    const card = real('Hedge Shredder');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, { label: 'shredder' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .library(...library)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    return g;
  };
  const attack = (g: ScenarioGame) => {
    g.act(0).activate('shredder');
    settle(g);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'shredder', target: { player: 1 } }]);
    g.passAll();
  };
  /** The lands on the battlefield, and whether each entered tapped. */
  const lands = (g: ScenarioGame): boolean[] =>
    g.state.battlefield.flatMap((id) => {
      const o = g.state.objects[id];
      return o?.card === null || o === undefined || o.id === g.object('shredder').id
        ? []
        : o.id === g.object('bears').id
          ? []
          : [o.tapped];
    });

  test('mills two when it attacks and puts the lands milled onto the battlefield tapped', () => {
    const g = game(['Forest', 'Forest', 'Plains', 'Plains']);
    attack(g);
    g.act(0).accept();
    settle(g);
    expect(size(g, 0, 'library')).toBe(2);
    expect(size(g, 0, 'graveyard')).toBe(0);
    expect(lands(g)).toEqual([true, true]);
  });

  test('a nonland card stays in the graveyard, and declining mills nothing', () => {
    const g = game(['Lightning Bolt', 'Forest', 'Plains']);
    attack(g);
    g.act(0).accept();
    settle(g);
    expect(size(g, 0, 'graveyard')).toBe(1);
    expect(lands(g)).toEqual([true]);
    const declined = game(['Forest', 'Forest']);
    attack(declined);
    declined.act(0).decline();
    settle(declined);
    expect(size(declined, 0, 'library')).toBe(2);
  });

  test('with fewer than two cards in the library it is not offered', () => {
    const g = game(['Forest']);
    attack(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect(size(g, 0, 'library')).toBe(1);
  });
});

describe('Scroll Rack', () => {
  const game = (library: readonly string[]) => {
    const card = real('Scroll Rack');
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, { label: 'rack' })
      .battlefield('Forest')
      .hand('Lightning Bolt', 'Grizzly Bears', 'Forest')
      .library(...library)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const names = (g: ScenarioGame, zone: 'hand' | 'library' | 'exile'): string[] => {
    const ids = zone === 'exile' ? g.state.exile : (g.state.seats[0]?.[zone] ?? []);
    return ids.map((id) => {
      const cardId = g.state.objects[id]?.card;
      const card = cardId ? g.state.cards[cardId] : undefined;
      return g.state.definitions[card?.definition ?? -1]?.name ?? '';
    });
  };
  const activate = (g: ScenarioGame) => {
    g.act(0).activate('rack').pay();
    g.passAll();
  };

  test('exchanges the chosen cards with the top of the library, in the order chosen', () => {
    const g = game(['Plains', 'Island', 'Swamp']);
    activate(g);
    g.act(0).chooseCards('Lightning Bolt', 'Grizzly Bears');
    expect(g.state.pending?.kind).toBe('arrangeCards');
    const cards = g.state.pending?.kind === 'arrangeCards' ? g.state.pending.cards : [];
    expect(cards).toHaveLength(2);
    g.act(0).arrange({ top: [...cards].reverse() });
    settle(g);
    expect(names(g, 'hand').sort()).toEqual(['Forest', 'Island', 'Plains']);
    expect(names(g, 'library')).toHaveLength(3);
    expect(names(g, 'library')[2]).toBe('Swamp');
    expect(names(g, 'exile')).toEqual([]);
    expect(g.state.seats[0]?.hand).toHaveLength(3);
  });

  test('a short library gives only what it has, without losing', () => {
    const g = game(['Plains']);
    activate(g);
    g.act(0).chooseCards('Lightning Bolt', 'Grizzly Bears', 'Forest');
    if (g.state.pending?.kind === 'arrangeCards') {
      g.act(0).arrange({ top: [...g.state.pending.cards] });
    }
    settle(g);
    expect(names(g, 'hand')).toEqual(['Plains']);
    expect(names(g, 'library')).toHaveLength(3);
  });

  test('choosing no card changes nothing', () => {
    const g = game(['Plains', 'Island']);
    activate(g);
    g.act(0).chooseCards();
    settle(g);
    expect(names(g, 'hand')).toHaveLength(3);
    expect(names(g, 'library')).toEqual(['Plains', 'Island']);
  });
});

describe('Gifts Ungiven', () => {
  const game = (library: readonly string[]) => {
    const card = real('Gifts Ungiven');
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .library(...library)
      .pool('UUUU')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const names = (g: ScenarioGame, zone: 'hand' | 'graveyard'): string[] =>
    (g.state.seats[0]?.[zone] ?? [])
      .map((id) => {
        const cardId = g.state.objects[id]?.card;
        const card = cardId ? g.state.cards[cardId] : undefined;
        return g.state.definitions[card?.definition ?? -1]?.name ?? '';
      })
      .filter((name) => name !== 'Gifts Ungiven')
      .sort();
  const cast = (g: ScenarioGame) => {
    g.act(0).cast('Gifts Ungiven', { targets: [{ player: 2 }], pay: true });
    g.passAll();
  };
  const offered = (g: ScenarioGame) => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`no choice: ${d?.kind}`);
    return d;
  };

  test('the targeted opponent picks two of four cards with different names', () => {
    const g = game(['Forest', 'Forest', 'Island', 'Swamp', 'Lightning Bolt']);
    cast(g);
    const search = offered(g);
    expect(search.min).toBe(0);
    expect(new Set(Object.values(search.distinctNames ?? {})).size).toBe(4);
    expect(() => g.act(0).chooseCards('Forest[0]', 'Forest[1]')).toThrow();
    g.act(0).chooseCards('Forest[0]', 'Island', 'Swamp', 'Lightning Bolt');
    const pick = offered(g);
    expect(pick.seat).toBe(2);
    expect([pick.min, pick.max]).toEqual([2, 2]);
    g.act(2).chooseCards({ name: 'Lightning Bolt', seat: 0 }, { name: 'Island', seat: 0 });
    settle(g);
    expect(names(g, 'graveyard')).toEqual(['Island', 'Lightning Bolt']);
    expect(names(g, 'hand')).toEqual(['Forest', 'Swamp']);
    expect(size(g, 0, 'library')).toBe(1);
  });

  test('with two cards found or fewer they all go to the graveyard, without a question', () => {
    const g = game(['Forest', 'Island', 'Swamp']);
    cast(g);
    g.act(0).chooseCards('Forest', 'Swamp');
    settle(g);
    expect(names(g, 'graveyard')).toEqual(['Forest', 'Swamp']);
    expect(names(g, 'hand')).toEqual([]);
  });
});

describe('Palantír of Orthanc', () => {
  const trigger = () => {
    const card = real('Palantír of Orthanc');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, { label: 'stone', counters: { influence: 1 } })
      .library('Grizzly Bears', 'Lightning Bolt', 'Plains', 'Island', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('end');
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error(`no scry: ${d?.kind}`);
    g.act(0).arrange({ top: [...d.cards] });
    return g;
  };

  test('the opponent may have you draw a card', () => {
    const g = trigger();
    expect(g.state.pending?.seat).toBe(2);
    g.act(2).accept();
    settle(g);
    expect(size(g, 0, 'hand')).toBe(1);
    expect(size(g, 0, 'graveyard')).toBe(0);
    g.expect.life(2, 20);
  });

  test('or else you mill a card for each influence counter and they lose its mana value', () => {
    // Two counters after this one: the two cards on top have mana value 2 and 1.
    const g = trigger();
    g.act(2).decline();
    settle(g);
    expect(size(g, 0, 'graveyard')).toBe(2);
    expect(size(g, 0, 'hand')).toBe(0);
    g.expect.life(2, 17);
    g.expect.life(1, 40);
  });
});

describe('Wheel of Misfortune', () => {
  const cast = () => {
    const card = real('Wheel of Misfortune');
    let b = scenario({ seats: 3 }).define(card).seat(0).hand(card.name, 'Forest').pool('RRR');
    for (const seat of [1, 2]) b = b.seat(seat).hand('Forest');
    for (const seat of [0, 1, 2]) {
      b = b
        .seat(seat)
        .life(20)
        .library(...Array.from({ length: 8 }, () => 'Plains'));
    }
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    return g;
  };

  test('the highest take the damage; all but the lowest discard and draw seven', () => {
    const g = cast();
    const first = g.state.pending;
    expect(first?.kind === 'chooseX' && first.secret).toBe(true);
    g.act(0).chooseX(0);
    // Nobody else is told before every number is chosen.
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseX(5);
    g.act(2).chooseX(5);
    settle(g);
    g.expect.life(0, 20);
    g.expect.life(1, 15);
    g.expect.life(2, 15);
    // Seat 0 chose the lowest: it keeps its Forest. The others discard one and draw seven.
    expect(size(g, 0, 'hand')).toBe(1);
    expect([size(g, 1, 'hand'), size(g, 2, 'hand')]).toEqual([7, 7]);
    expect([size(g, 1, 'graveyard'), size(g, 2, 'graveyard')]).toEqual([1, 1]);
  });

  test('when everyone chooses the same number all take it and nobody discards', () => {
    const g = cast();
    for (const seat of [0, 1, 2]) g.act(seat).chooseX(3);
    settle(g);
    for (const seat of [0, 1, 2]) {
      g.expect.life(seat, 17);
      expect(size(g, seat, 'hand')).toBe(1);
    }
  });
});
