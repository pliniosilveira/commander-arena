// Desert Warfare: the REAL card of the golden corpus read through the grammar only and played through applyAction. The first ability is one ability of two events (a Desert you
// sacrifice, a Desert card put into your graveyard from your hand or library, CR 603.2c, 701.21, 404.1) that creates a delayed triggered ability at the beginning of your next end
// step (CR 603.7) about the card of the event (CR 603.7c): it is put onto the battlefield under your control only if it is still in the graveyard (CR 400.7). The second ability
// counts the Deserts you control as "that many" (CR 603.4, 608.2c). The Desert, the spells and the Sand Warrior stand-ins are SYNTHETIC (named so); the rulings are the ones of the card.
import { readFileSync } from 'node:fs';
import { type Action, type CardDefinition, type GameState, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  return imported.definition;
}

const WARFARE = real('Desert Warfare');
const DUNE = parsed('SYNTHETIC Dune', 'Land — Desert', '');
const SAC = parsed('SYNTHETIC Sacrifice Desert', 'Sorcery', 'Sacrifice a Desert.', {
  manaCost: '{1}',
});
const DISCARD = parsed('SYNTHETIC Discard One', 'Sorcery', 'Discard a card.', { manaCost: '{1}' });
const MILL = parsed('SYNTHETIC Mill Three', 'Sorcery', 'Mill three cards.', { manaCost: '{1}' });
const MILL_ALL = parsed('SYNTHETIC Mill Each', 'Sorcery', 'Each player mills three cards.', {
  manaCost: '{1}',
});
const DESTROY = parsed('SYNTHETIC Destroy Land', 'Sorcery', 'Destroy target land.', {
  manaCost: '{1}',
});
const EXILE_YARD = parsed(
  'SYNTHETIC Exile Yard',
  'Sorcery',
  'Exile all cards from your graveyard.',
  { manaCost: '{1}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Island');

/** Passes priority until the stack is empty, ordering triggers as offered. */
function settle(g: {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: 0 | 1 | 2): readonly Action[];
  choose(seat: 0 | 1 | 2, action: Action): unknown;
}) {
  for (let i = 0; i < 24; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as 0 | 1 | 2, g.legalActions(d.seat as 0 | 1 | 2)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

const base = (seats: 2 | 3) => {
  const b = scenario({ seats })
    .define(WARFARE)
    .define(DUNE)
    .define(SAC)
    .define(DISCARD)
    .define(MILL)
    .define(MILL_ALL)
    .define(DESTROY)
    .define(EXILE_YARD);
  return b;
};

const duneView = (g: { state: GameState }, seat: 0 | 1 | 2) =>
  getView(g.state, seat).battlefield.filter((o) => o.name === DUNE.name && o.controller === seat);

describe('Desert Warfare, first ability (CR 603.2c, 603.7, 603.7c, 400.7)', () => {
  test('read as two abilities of one effect: a Desert sacrificed, and a Desert card put into your graveyard from the hand or library', () => {
    const triggers = (WARFARE.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a.trigger] : [],
    );
    expect(triggers).toContainEqual({
      kind: 'permanentSacrificed',
      by: 'you',
      filter: { subtypes: ['Desert'] },
    });
    expect(triggers).toContainEqual({
      kind: 'putIntoGraveyard',
      who: 'you',
      from: 'handOrLibrary',
      filter: { subtypes: ['Desert'] },
    });
  });

  test('a Desert you sacrifice comes back under your control at the beginning of your next end step', () => {
    const g = base(2)
      .seat(0)
      .hand(SAC.name)
      .battlefield(WARFARE.name)
      .battlefield(DUNE.name)
      .battlefield('Plains', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(SAC.name, { pay: true });
    settle(g);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(1);
    g.expect.noObject(DUNE.name, { zone: 'graveyard' });
    expect(g.state.delayedTriggers).toEqual([]);
  });

  test('a Desert card you discard comes back (CR 701.9a: it is put into the graveyard from your hand)', () => {
    const g = base(2)
      .seat(0)
      .hand(DISCARD.name, DUNE.name)
      .battlefield(WARFARE.name)
      .battlefield('Plains', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(DISCARD.name, { pay: true });
    settle(g);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(1);
  });

  test('a Desert card you mill comes back, and only the Desert among the milled cards', () => {
    const g = base(2)
      .seat(0)
      .hand(MILL.name)
      .battlefield(WARFARE.name)
      .battlefield('Plains', { count: 2 })
      .library('Island', DUNE.name, 'Island', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(MILL.name, { pay: true });
    settle(g);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(1);
    g.expect.zone('Island', 'graveyard', { seat: 0, count: 2 });
  });

  test('a card that is not a Desert does nothing', () => {
    const g = base(2)
      .seat(0)
      .hand(MILL.name)
      .battlefield(WARFARE.name)
      .battlefield('Plains', { count: 2 })
      .library('Island', 'Plains', 'Island', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(MILL.name, { pay: true });
    settle(g);
    expect(g.state.delayedTriggers).toEqual([]);
  });

  test('a Desert that is destroyed is put into the graveyard from the battlefield, which is neither a sacrifice nor the hand or the library: it stays', () => {
    const g = base(2)
      .seat(0)
      .hand(DESTROY.name)
      .battlefield(WARFARE.name)
      .battlefield(DUNE.name)
      .battlefield('Plains', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(DESTROY.name, { pay: true, targets: [DUNE.name] });
    settle(g);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(0);
  });

  test('ruling: a Desert that left the graveyard before the delayed ability resolves stays where it is (CR 400.7)', () => {
    const g = base(2)
      .seat(0)
      .hand(MILL.name, EXILE_YARD.name)
      .battlefield(WARFARE.name)
      .battlefield('Plains', { count: 4 })
      .library(DUNE.name, 'Island', 'Island', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(MILL.name, { pay: true });
    settle(g);
    g.act(0).cast(EXILE_YARD.name, { pay: true });
    settle(g);
    g.expect.zone(DUNE.name, 'exile', { seat: 0 });
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(0);
    g.expect.zone(DUNE.name, 'exile', { seat: 0 });
  });

  test('ruling: a Desert put into your graveyard before Desert Warfare entered is not returned', () => {
    const g = base(2)
      .seat(0)
      .hand(WARFARE.name)
      .graveyard(DUNE.name)
      .battlefield('Forest', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(WARFARE.name, { pay: true });
    settle(g);
    expect(g.state.delayedTriggers).toEqual([]);
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(0);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 0 });
  });

  test('with three seats only the Desert of the controller comes back, to the battlefield of the controller', () => {
    const g = base(3)
      .seat(0)
      .hand(MILL_ALL.name)
      .battlefield(WARFARE.name)
      .battlefield('Plains', { count: 2 })
      .library(DUNE.name, 'Island', 'Island', ...FILLER)
      .seat(1)
      .library(DUNE.name, 'Island', 'Island', ...FILLER)
      .seat(2)
      .library(DUNE.name, 'Island', 'Island', ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(MILL_ALL.name, { pay: true });
    settle(g);
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('end');
    settle(g);
    expect(duneView(g, 0)).toHaveLength(1);
    expect(duneView(g, 1)).toHaveLength(0);
    expect(duneView(g, 2)).toHaveLength(0);
    g.expect.zone(DUNE.name, 'graveyard', { seat: 1 });
    g.expect.zone(DUNE.name, 'graveyard', { seat: 2 });
  });
});

describe('Desert Warfare, second ability (CR 603.4, 608.2c, 205.3i)', () => {
  const tokens = (g: { state: GameState }) =>
    getView(g.state, 0).battlefield.filter((o) => o.name === 'Sand Warrior');

  const game = (mine: number, theirs: number) =>
    base(3)
      .seat(0)
      .battlefield(WARFARE.name)
      .battlefield(DUNE.name, { count: mine })
      .library(...FILLER)
      .seat(1)
      .battlefield(DUNE.name, { count: Math.max(theirs, 1) })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 1 })
      .build();

  test('five Deserts: five 1/1 Sand Warriors with haste', () => {
    const g = game(5, 0);
    g.advanceTo('beginningOfCombat');
    settle(g);
    const found = tokens(g);
    expect(found).toHaveLength(5);
    expect(found.every((t) => t.power === 1 && t.toughness === 1)).toBe(true);
    expect(found.every((t) => t.keywords.includes('haste'))).toBe(true);
    expect(found.every((t) => t.colors.length === 3)).toBe(true);
  });

  test('seven Deserts: seven tokens, as many as the Deserts you control (that many)', () => {
    const g = game(7, 0);
    g.advanceTo('beginningOfCombat');
    settle(g);
    expect(tokens(g)).toHaveLength(7);
  });

  test('four Deserts you control and Deserts of an opponent: no tokens (you control five or more)', () => {
    const g = game(4, 3);
    g.advanceTo('beginningOfCombat');
    settle(g);
    expect(tokens(g)).toHaveLength(0);
  });
});
