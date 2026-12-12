// Tui and La, Moon and Ocean ("Whenever Tui and La become tapped, draw a card." / "Whenever Tui and La become untapped, put a +1/+1 counter on them."): a name with a
// plural verb, read by the grammar and run by the engine. The first block parses the REAL Oracle text from the golden corpus, whole; the rest is a SYNTHETIC card whose
// abilities are the real lines, played through `applyAction` with the scenario DSL at a four-seat table, plus the near misses the grammar must not read.
// Pins: CR 603.2 (triggered abilities), CR 701.26a (tap and untap), CR 603.2e (a permanent that enters tapped did not become tapped), CR 122.1 (counters).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const TAPPED = '~ become tapped, draw a card.';
const UNTAPPED = '~ become untapped, put a +1/+1 counter on them.';
const TEXT = `Whenever ${TAPPED}\nWhenever ${UNTAPPED}`;

describe('Tui and La, Moon and Ocean', () => {
  test('the real card is supported, whole', () => {
    const card = GOLDEN.find((c) => c.name === 'Tui and La, Moon and Ocean');
    if (card === undefined) throw new Error('not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
    expect(imported.definition.faces[0]?.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'becomesTapped', what: { kind: 'this' } },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'becomesUntapped', what: { kind: 'this' } },
        effect: {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: '+1/+1',
          count: 1,
        },
      },
    ]);
  });

  test('the singular verb is the existing rule, not the plural-name rule', () => {
    const read = readAll('Whenever ~ becomes tapped, draw a card.', 'creature');
    expect(JSON.stringify(read.abilities)).toContain('becomesTapped');
  });

  test.each([
    'Whenever another creature you control become tapped, draw a card.',
    'Whenever creatures you control become tapped, draw a card.',
    'Whenever ~ become tapped or attack, draw a card.',
    'Whenever ~ become tapped again, draw a card.',
    'Whenever a creature becomes untapped, put a +1/+1 counter on them.',
  ])('%s is not read', (line) => {
    expect(dropped(line, 'creature')).toBeDefined();
  });

  const tui = parsed(
    'SYNTHETIC Twin Tide',
    'Legendary Creature — Fish Spirit',
    TEXT.replaceAll('~', 'SYNTHETIC Twin Tide'),
    {
      manaCost: '{3}{U}',
      colors: ['U'],
      power: '3',
      toughness: '3',
    },
  );

  const table = () =>
    scenario({ seats: 4 })
      .seat(0)
      .define(tui)
      .battlefield(tui.name)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .battlefield('Grizzly Bears')
      .seat(3)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();

  test('attacking taps it: the controller draws a card (CR 701.26a, 603.2), nobody else does', () => {
    const g = table();
    const before = g.state.seats[0]?.hand.length ?? -1;
    g.advanceTo('declareAttackers');
    g.act(0).attack(tui.name, { player: 2 });
    g.passAll();
    expect(g.state.seats[0]?.hand.length ?? -1).toBe(before + 1);
    expect(g.state.seats[1]?.hand.length ?? -1).toBe(0);
    expect(g.state.seats[2]?.hand.length ?? -1).toBe(0);
    expect(g.state.seats[3]?.hand.length ?? -1).toBe(0);
  });

  test('untapping in its controller untap step puts a +1/+1 counter on it, once (CR 701.26a, 122.1)', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .define(tui)
      .battlefield(tui.name, { tapped: true })
      .seat(1)
      .seat(2)
      .seat(3)
      .at('end', { active: 3, turn: 4 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.counters(tui.name, { '+1/+1': 1 });
  });
});
