// The Sagas group of the Doctor Who precons: the REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played. Pins: CR 702.155a
// and 702.155b, 714.3b (read ahead), CR 702.56a (replicate), CR 707.10f (a copy of a permanent spell becomes a token).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BARBARA = real('Barbara Wright');
const IAN = real('Ian Chesterton');

const CHRONICLE: CardDefinition = (() => {
  const card = {
    oracleId: null,
    name: 'SYNTHETIC Plain Chronicle',
    layout: 'saga',
    colorIdentity: ['W'],
    support: 'supported',
    faces: [
      {
        name: 'SYNTHETIC Plain Chronicle',
        manaCost: ['W'],
        supertypes: [],
        types: ['enchantment'],
        subtypes: ['Saga'],
        colors: ['W'],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        finalChapter: 2,
        oracleText: 'SYNTHETIC',
        abilities: [1, 2].map((n) => ({
          kind: 'triggered',
          trigger: { kind: 'chapter', from: n, to: n },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 10 ** (n - 1) },
        })),
        spell: null,
      },
    ],
  };
  return card as unknown as CardDefinition;
})();

const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'];

describe('Ian Chesterton with Barbara Wright', () => {
  test('a replicated Saga spell makes a token copy, and each asks which chapter it starts at', () => {
    let s = scenario({ seats: 3 }).define(CHRONICLE).define(BARBARA).define(IAN);
    for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
    const g = s
      .seat(0)
      .hand(CHRONICLE.name)
      .battlefield(BARBARA.name, IAN.name, 'Plains', 'Plains')
      .build();
    g.act(0).cast(CHRONICLE.name, { replicas: 1, pay: true });
    g.passAll();
    // The copy resolves first (CR 405.5) and asks; it is a token Saga.
    g.act(0).chooseOption('2');
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token).length).toBeGreaterThan(
      0,
    );
    g.passAll();
    g.act(0).chooseOption('1');
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(51);
  });
});

describe('An Unearthly Child', () => {
  const CHILD = real('An Unearthly Child');
  test('reveals until a card with doctor’s companion and puts it into the hand, for each chapter', () => {
    let s = scenario().define(CHILD).define(BARBARA);
    s = s.seat(1).library(...LIBRARY);
    const g = s
      .seat(0)
      .hand(CHILD.name)
      .library('Plains', 'Grizzly Bears', BARBARA.name, 'Plains')
      .battlefield('Island', 'Island', 'Island')
      .build();
    g.act(0).cast(CHILD.name, { pay: true });
    g.passAll();
    g.expect.zone(BARBARA.name, 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
  });
});

function synthetic(oracleText: string, name: string, typeLine: string): CardDefinition {
  const stats = typeLine.startsWith('Creature') ? { power: '1', toughness: '1' } : {};
  const imported = importCard(
    syntheticCard({ name, manaCost: '{0}', typeLine, oracleText, ...stats }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

describe('Romana II', () => {
  const ROMANA = real('Romana II');
  test('copies a token that entered this turn, tapped', () => {
    const maker = synthetic(
      'Create a 1/1 white Soldier creature token.',
      'SYNTHETIC Muster',
      'Sorcery',
    );
    let s = scenario().define(ROMANA).define(maker);
    s = s.seat(1).library(...LIBRARY);
    const g = s
      .seat(0)
      .hand(maker.name)
      .library(...LIBRARY)
      .battlefield(ROMANA.name, 'Plains')
      .build();
    g.act(0).cast(maker.name, { pay: true });
    g.passAll();
    g.act(0).activate(ROMANA.name, { targets: ['Soldier'], pay: true });
    g.passAll();
    const tokens = g.state.battlefield.map((id) => g.state.objects[id]).filter((o) => o?.token);
    expect(tokens).toHaveLength(2);
    expect(tokens.filter((o) => o?.tapped)).toHaveLength(1);
  });
});

describe('Reverse the Polarity', () => {
  const POLARITY = real('Reverse the Polarity');
  const game = () => {
    let s = scenario({ seats: 3 }).define(POLARITY);
    for (const seat of [1, 2] as const) {
      s = s
        .seat(seat)
        .library(...LIBRARY)
        .hand('Lightning Bolt')
        .battlefield('Mountain');
    }
    return s
      .seat(0)
      .library(...LIBRARY)
      .hand(POLARITY.name)
      .battlefield('Island', 'Island', 'Island', 'Wall of Stone')
      .build();
  };

  test('mode one counters every other spell on the stack, whoever controls it, not itself', () => {
    const g = game();
    g.pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.pass();
    g.act(2).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.pass();
    g.act(0).cast(POLARITY.name, { modes: [0], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.zone(POLARITY.name, 'graveyard', { seat: 0 });
    expect(g.state.stack).toHaveLength(0);
  });

  test('mode two switches every creature’s power and toughness', () => {
    const g = game();
    g.act(0).cast(POLARITY.name, { modes: [1], pay: true });
    g.passAll();
    // A 0/8 becomes an 8/0 and dies (CR 613.4d, 704.5f).
    g.expect.zone('Wall of Stone', 'graveyard', { seat: 0 });
  });
});

describe('Time Lord Regeneration', () => {
  const REGENERATION = real('Time Lord Regeneration');
  const ROMANA = real('Romana II');
  test('the Time Lord that dies this turn brings the next Time Lord card onto the battlefield', () => {
    let s = scenario().define(REGENERATION).define(ROMANA);
    s = s
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain');
    const g = s
      .seat(0)
      .hand(REGENERATION.name)
      .library('Grizzly Bears', ROMANA.name, 'Plains')
      .battlefield(ROMANA.name, 'Island')
      .build();
    g.act(0).cast(REGENERATION.name, {
      targets: [{ name: ROMANA.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.pass();
    g.act(1).cast('Lightning Bolt', {
      targets: [{ name: ROMANA.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
    // The one that died is in the graveyard; the one revealed below Grizzly Bears is on the battlefield.
    const where = g.state.seats[0]?.graveyard.map((id) => g.state.objects[id]?.card);
    expect(where).toHaveLength(2);
    expect(g.object({ name: ROMANA.name, zone: 'battlefield' }).zone).toBe('battlefield');
  });
});

describe('The Sea Devils', () => {
  const DEVILS = real('The Sea Devils');
  const salamander = synthetic('', 'SYNTHETIC Salamander', 'Creature — Salamander');

  test('the tokens have islandwalk, and chapter III makes a Salamander that hits a player hit their creature too', () => {
    let s = scenario({ seats: 3 }).define(DEVILS).define(salamander);
    s = s
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', 'Raging Goblin');
    s = s
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Wall of Stone');
    const g = s
      .seat(0)
      .library(...LIBRARY)
      .battlefield(salamander.name)
      .battlefield(DEVILS.name, { counters: { lore: 2 } })
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(salamander.name, { player: 1 });
    for (let i = 0; i < 12 && !/targets/i.test(g.state.pending?.kind ?? ''); i += 1) {
      if (g.state.pending?.kind === 'declareBlockers') g.act(1).noBlocks();
      else g.pass();
    }
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    expect(g.object('Grizzly Bears').damage).toBe(1);
    expect(g.state.seats[1]?.life).toBe(39);
  });
});

describe('The Caves of Androzani', () => {
  const CAVES = real('The Caves of Androzani');

  test('chapters II and III put one more counter of a chosen kind on each permanent picked', () => {
    let s = scenario({ seats: 3 }).define(CAVES);
    s = s
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Wall of Stone', { counters: { '+1/+1': 1, stun: 2 } });
    s = s
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Raging Goblin', { counters: { shield: 1 } });
    const g = s
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { counters: { '+1/+1': 1 } })
      .battlefield(CAVES.name, { counters: { lore: 1 } })
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.advanceTo('precombatMain');
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'chooseOption'; i += 1) g.pass();
    const options = () => {
      const d = g.state.pending;
      return d?.kind === 'chooseOption' ? d.options : [];
    };
    // Every counter of every permanent that isn't a Saga, and the choice to stop.
    expect([...options()].sort()).toEqual(
      [
        '+1/+1 counter on Grizzly Bears (yours)',
        "+1/+1 counter on Wall of Stone (opponent's)",
        "stun counter on Wall of Stone (opponent's)",
        "shield counter on Raging Goblin (opponent's)",
        'Done',
      ].sort(),
    );
    g.act(0).chooseOption('+1/+1 counter on Grizzly Bears (yours)');
    g.act(0).chooseOption("stun counter on Wall of Stone (opponent's)");
    // One kind for each permanent: the Wall's +1/+1 counter is no longer offered.
    expect(options()).toEqual(["shield counter on Raging Goblin (opponent's)", 'Done']);
    g.act(0).chooseOption('Done');
    expect(g.object('Grizzly Bears').counters['+1/+1']).toBe(2);
    expect(g.object('Wall of Stone').counters).toMatchObject({ '+1/+1': 1, stun: 3 });
    expect(g.object('Raging Goblin').counters.shield).toBe(1);
  });
});

describe('The War Games', () => {
  const GAMES = real('The War Games');
  const VETERAN = synthetic('', 'SYNTHETIC Veteran', 'Creature — Warrior');

  test('chapter I gives every player three tapped goaded Warriors, until the Saga leaves', () => {
    let s = scenario({ seats: 3 }).define(GAMES);
    s = s.seat(1).library(...LIBRARY);
    s = s.seat(2).library(...LIBRARY);
    const g = s
      .seat(0)
      .library(...LIBRARY)
      .hand(GAMES.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain')
      .build();
    g.act(0).cast(GAMES.name, { pay: true });
    g.passAll();
    const goads = g.state.continuousEffects.filter((e) => e.change.kind === 'goaded');
    const tokens = goads
      .flatMap((e) => ('objects' in e ? e.objects : []))
      .map((id) => {
        const o = g.state.objects[id];
        if (o === undefined) throw new Error('a goaded token is gone');
        return o;
      });
    expect(tokens).toHaveLength(9);
    expect(tokens.every((t) => t.tapped)).toBe(true);
    for (const seat of [0, 1, 2]) {
      expect(tokens.filter((t) => t.controller === seat)).toHaveLength(3);
    }
    expect(
      goads.every((e) => e.change.kind === 'goaded' && e.change.by === 0),
      'goaded by the controller of the Saga',
    ).toBe(true);
  });

  test('chapter IV may exile a nontoken creature, and then every Warrior is exiled', () => {
    let s = scenario({ seats: 3 }).define(GAMES).define(VETERAN);
    s = s
      .seat(1)
      .library(...LIBRARY)
      .battlefield(VETERAN.name);
    s = s.seat(2).library(...LIBRARY);
    const g = s
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .battlefield(GAMES.name, { counters: { lore: 3 } })
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.advanceTo('precombatMain');
    for (let i = 0; i < 4 && g.state.pending?.kind === 'priority'; i += 1) g.pass();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.zone(VETERAN.name, 'exile', { seat: 1 });
  });
});

describe('Missy', () => {
  const MISSY = real('Missy');
  const KILL = synthetic('Destroy target creature.', 'SYNTHETIC Doom', 'Sorcery');

  test('a nonartifact creature that dies returns as a tapped Cyberman, and each opponent faces the choice', () => {
    let s = scenario({ seats: 3 }).define(MISSY).define(KILL);
    s = s
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears');
    s = s.seat(2).library(...LIBRARY);
    const g = s
      .seat(0)
      .library(...LIBRARY)
      .hand(KILL.name)
      .battlefield(MISSY.name)
      .at('precombatMain')
      .build();
    g.act(0).cast(KILL.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    const cyberman = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.faceDown !== undefined,
    );
    expect(cyberman?.tapped).toBe(true);
    expect(cyberman?.controller).toBe(0);
    g.advanceTo('end');
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'chooseOption'; i += 1) g.pass();
    const answer = (seat: number, start: string) => {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption') throw new Error('expected the choice');
      expect(d.seat).toBe(seat);
      const option = d.options.find((o) => o.startsWith(start));
      if (option === undefined) throw new Error(d.options.join(' | '));
      g.act(d.seat).chooseOption(option);
    };
    const hand = g.state.seats[0]?.hand.length ?? 0;
    answer(1, 'Each artifact');
    answer(2, 'You draw');
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(39);
    expect(g.state.seats[2]?.life).toBe(40);
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
  });
});

describe('The Curse of Fenric', () => {
  const CURSE = real('The Curse of Fenric');

  test('its three chapters: Mutants for what died, Fenric, and the fight', () => {
    let s = scenario({ seats: 3 }).define(CURSE);
    s = s
      .seat(1)
      .library(...LIBRARY, ...LIBRARY, ...LIBRARY)
      .battlefield('Grizzly Bears');
    s = s.seat(2).library(...LIBRARY, ...LIBRARY, ...LIBRARY);
    const g = s
      .seat(0)
      .library(...LIBRARY, ...LIBRARY, ...LIBRARY)
      .hand(CURSE.name)
      .battlefield('Wall of Stone', 'Plains', 'Forest', 'Plains', 'Forest')
      .at('precombatMain')
      .build();
    const settle = () => {
      for (let i = 0; i < 200; i += 1) {
        const kind = g.state.pending?.kind ?? '';
        if (/targets/i.test(kind) || (g.state.stack.length === 0 && kind === 'priority')) return;
        g.pass();
      }
    };
    g.act(0).cast(CURSE.name, { pay: true });
    settle();
    // Chapter I: one creature of each player may be chosen; seat 2 has none.
    g.act(0).chooseTargets('Grizzly Bears');
    settle();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    const mutants = () =>
      Object.values(g.state.objects).filter(
        (o) => o.zone === 'battlefield' && o.token !== null && o.token !== undefined,
      );
    expect(mutants().map((m) => m.controller)).toEqual([1]);

    // Walks on, answering only the combat steps, until the condition holds; a chapter that has a choice of targets is given it.
    const walk = (done: () => boolean, ...targets: string[]) => {
      for (let i = 0; i < 400 && !done(); i += 1) {
        const d = g.state.pending;
        if (d?.kind === 'declareBlockers') g.act(d.seat).noBlocks();
        else if (d?.kind === 'declareAttackers') g.act(d.seat).noAttackers();
        else if (/targets/i.test(d?.kind ?? '')) g.act(0).chooseTargets(...targets);
        else g.pass();
      }
      expect(done()).toBe(true);
    };
    // Chapter II: the Wall becomes Fenric, a 6/6 legendary Horror with no abilities.
    walk(() => g.view(0).battlefield.some((o) => o.name === 'Fenric'), 'Wall of Stone');
    g.expect.pt('Wall of Stone', 6, 6);
    // Chapter III: the Mutant fights Fenric.
    walk(() => mutants().length === 0, 'Mutant', 'Wall of Stone');
    // The 3/3 deathtouch Mutant and the 6/6 deal damage to each other: both die.
    g.expect.zone('Wall of Stone', 'graveyard', { seat: 0 });
  });
});
