// "Whenever a creature is exiled from the battlefield" (Soulherder) and "Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or
// more permanents from the battlefield" (Hero of Bretagard, Ranar the Ever-Watchful), with the "as long as ~ has five or more counters on it, it has flying and is an Angel in addition to its
// other types" statics of Hero of Bretagard (CR 603.2c, 406.1, 400.7, 613.1d, 613.8). SYNTHETIC cards, written with the Oracle wording, read through the grammar only and played through
// applyAction.
import type { Action, GameState } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Island');
const SMALL = { manaCost: '{1}', power: '1', toughness: '1' } as const;

const HERDER = parsed(
  'SYNTHETIC Herder',
  'Creature — Spirit',
  'Whenever a creature is exiled from the battlefield, put a +1/+1 counter on ~.',
  { manaCost: '{3}{U}', power: '2', toughness: '2' },
);
const HERO = parsed(
  'SYNTHETIC Hero',
  'Creature — Human Warrior',
  [
    'Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield, put that many +1/+1 counters on ~.',
    'As long as ~ has five or more counters on it, it has flying and is an Angel in addition to its other types.',
    'As long as ~ has ten or more counters on it, it has indestructible and is a God in addition to its other types.',
  ].join('\n'),
  { manaCost: '{3}{W}', power: '3', toughness: '3', colors: ['W'] },
);
const WATCHER = parsed(
  'SYNTHETIC Watcher',
  'Creature — Spirit',
  'Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield, create a 1/1 white Spirit creature token with flying.',
  { manaCost: '{2}{W}', power: '2', toughness: '2', colors: ['W'] },
);
const EXILE_ONE = parsed('SYNTHETIC Exile One', 'Sorcery', 'Exile target creature.', {
  manaCost: '{1}',
});
const EXILE_ALL = parsed(
  'SYNTHETIC Exile All',
  'Sorcery',
  'Exile all creatures your opponents control.',
  {
    manaCost: '{1}',
  },
);
const OPP_EXILE = parsed('SYNTHETIC Opp Exile', 'Instant', 'Exile target creature.', {
  manaCost: '{1}',
});
const FORETOLD = parsed('SYNTHETIC Foretold', 'Sorcery', 'You gain 1 life.\nForetell {W}', {
  manaCost: '{3}{W}',
});
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const ELF = parsed('SYNTHETIC Elf', 'Creature — Elf', '', SMALL);

/** Passes priority until the stack is empty; two triggers at once are put on the stack in the order the engine offers first (CR 603.3b). */
function settle(g: {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: 0 | 1 | 2): readonly Action[];
  choose(seat: 0 | 1 | 2, action: Action): unknown;
}) {
  for (let i = 0; i < 16; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as 0 | 1 | 2, g.legalActions(d.seat as 0 | 1 | 2)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

/** Seat 0 holds the exile spells and `own`; seat 1 holds an instant and a bear of its own; a third seat has a bear too. */
function game(own: readonly string[], options: { counters?: number; active?: 0 | 1 } = {}) {
  const b = scenario({ seats: 3 })
    .define(HERDER)
    .define(HERO)
    .define(WATCHER)
    .define(EXILE_ONE)
    .define(EXILE_ALL)
    .define(OPP_EXILE)
    .define(FORETOLD)
    .define(BEAR)
    .define(ELF)
    .seat(0)
    .hand(EXILE_ONE.name, EXILE_ALL.name, FORETOLD.name)
    .battlefield('Plains', { count: 6 })
    .battlefield(BEAR.name, { label: 'mine' });
  for (const name of own) {
    b.battlefield(
      name,
      options.counters === undefined ? {} : { counters: { '+1/+1': options.counters } },
    );
  }
  return b
    .library(...FILLER)
    .seat(1)
    .hand(OPP_EXILE.name, FORETOLD.name)
    .battlefield('Island', { count: 3 })
    .battlefield('Plains', { count: 3 })
    .battlefield(ELF.name, { label: 'theirs' })
    .library(...FILLER)
    .seat(2)
    .battlefield(ELF.name, { label: 'third' })
    .library(...FILLER)
    .at('precombatMain', { active: options.active ?? 0, turn: 1 })
    .build();
}

describe('the grammar reads the lines', () => {
  test.each([
    ['a creature is exiled from the battlefield', HERDER, 'leavesBattlefield'],
    ['the batch of cards from the hand and permanents (counters)', HERO, 'exiledBatch'],
    ['the batch of cards from the hand and permanents (token)', WATCHER, 'exiledBatch'],
  ])('%s', (_what, card, kind) => {
    expect(
      card.faces[0]?.abilities.some((a) => a.kind === 'triggered' && a.trigger.kind === kind),
    ).toBe(true);
  });
});

describe('a creature is exiled from the battlefield (CR 603.6c, 603.10a, 406.1)', () => {
  test('whoever exiles it and whoever controlled it, even a creature of another player', () => {
    const g = game([HERDER.name]);
    g.act(0).cast(EXILE_ONE.name, { pay: true, targets: ['theirs'] });
    settle(g);
    g.expect.counters(HERDER.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('an opponent’s spell that exiles a creature triggers it too', () => {
    const g = game([HERDER.name], { active: 1 });
    g.act(1).cast(OPP_EXILE.name, { pay: true, targets: ['mine'] });
    settle(g);
    g.expect.counters(HERDER.name, { '+1/+1': 1 });
  });

  test('a creature that goes to a graveyard does not trigger it', () => {
    const destroy = parsed('SYNTHETIC Destroy', 'Sorcery', 'Destroy target creature.', {
      manaCost: '{1}',
    });
    const g = scenario()
      .define(HERDER)
      .define(destroy)
      .define(BEAR)
      .seat(0)
      .hand(destroy.name)
      .battlefield('Plains', { count: 2 })
      .battlefield(HERDER.name)
      .battlefield(BEAR.name, { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(destroy.name, { pay: true, targets: ['mine'] });
    settle(g);
    g.expect.counters(HERDER.name, {});
  });
});

describe('one or more cards put into exile from your hand or exiled by your spell or ability (CR 603.2c)', () => {
  test('a permanent your spell exiles gives that many counters, one for one', () => {
    const g = game([HERO.name]);
    g.act(0).cast(EXILE_ONE.name, { pay: true, targets: ['theirs'] });
    settle(g);
    g.expect.counters(HERO.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('two permanents exiled together are one trigger that counts both', () => {
    const g = game([HERO.name]);
    // "Exile all creatures your opponents control": the elves of both other seats, in one batch.
    g.act(0).cast(EXILE_ALL.name, { pay: true });
    settle(g);
    g.expect.counters(HERO.name, { '+1/+1': 2 });
    g.expect.zone(BEAR.name, 'battlefield');
  });

  test('a spell an opponent controls that exiles your permanent does not trigger it', () => {
    const g = game([HERO.name, WATCHER.name], { active: 1 });
    g.act(1).cast(OPP_EXILE.name, { pay: true, targets: ['mine'] });
    settle(g);
    g.expect.zone(BEAR.name, 'exile');
    g.expect.counters(HERO.name, {});
    g.expect.counters(HERO.name, {});
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(tokens).toHaveLength(0);
  });

  test('a card foretold from your hand is put into exile from your hand: one counter', () => {
    const g = game([HERO.name]);
    g.act(0).foretell(FORETOLD.name, { pay: true });
    settle(g);
    g.expect.counters(HERO.name, { '+1/+1': 1 });
  });

  test('a card an opponent foretells from their own hand is not put into exile from your hand', () => {
    const g = game([HERO.name], { active: 1 });
    g.act(1).foretell(FORETOLD.name, { pay: true });
    settle(g);
    g.expect.counters(HERO.name, {});
  });

  test('the token ability makes one Spirit per batch, however many were exiled', () => {
    const g = game([WATCHER.name]);
    g.act(0).cast(EXILE_ALL.name, { pay: true });
    settle(g);
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(tokens).toHaveLength(1);
  });
});

describe('as long as ~ has five or more counters on it (CR 122.1, 613.1d, 613.8)', () => {
  test('under five counters it is only what it printed', () => {
    const g = game([HERO.name], { counters: 4 });
    g.expect.derived(HERO.name, { subtypes: ['Human', 'Warrior'], keywords: [] });
  });

  test('five counters: flying, and an Angel in addition to its other types', () => {
    const g = game([HERO.name], { counters: 5 });
    g.expect.derived(HERO.name, {
      types: ['creature'],
      subtypes: ['Angel', 'Human', 'Warrior'],
      keywords: ['flying'],
    });
  });

  test('a card exiled by your spell can lift it to five counters', () => {
    const g = game([HERO.name], { counters: 4 });
    g.act(0).cast(EXILE_ONE.name, { pay: true, targets: ['theirs'] });
    settle(g);
    g.expect.counters(HERO.name, { '+1/+1': 5 });
    g.expect.derived(HERO.name, { keywords: ['flying'], subtypes: ['Angel', 'Human', 'Warrior'] });
  });

  test('ten counters: indestructible and a God too', () => {
    const g = game([HERO.name], { counters: 10 });
    g.expect.derived(HERO.name, {
      subtypes: ['Angel', 'God', 'Human', 'Warrior'],
      keywords: ['flying', 'indestructible'],
    });
  });
});
