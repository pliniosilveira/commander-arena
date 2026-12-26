// Rebuff the Wicked (top 1,500, group 6), the real card of the golden corpus: a counter of a spell that targets a permanent you control (CR 115.1, 608.2b). The other cards are
// SYNTHETIC. Three seats.
import { readFileSync } from 'node:fs';
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Rebuff the Wicked');
if (found === undefined) throw new Error('not in the golden corpus');
const rebuff = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);

const spell = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Instant', text, { manaCost: '{0}' });
const two = spell('Twin Bolt', 'Destroy up to two target creatures.');
const bounce = spell('Bounce', 'Return target creature to its owner’s hand.');
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{0}',
  power: '2',
  toughness: '2',
});

function table() {
  const b = scenario({ seats: 3 });
  for (const def of [rebuff.definition, two, bounce, bear]) b.define(def);
  b.seat(0)
    .battlefield(bear.name)
    .hand(rebuff.definition.name, bounce.name)
    .battlefield('Plains', { count: 3 });
  b.seat(1).hand(two.name);
  b.seat(2).battlefield(bear.name);
  return b.at('precombatMain', { active: 1 }).build();
}

const canCounter = (g: ReturnType<typeof table>) => {
  const card = g.object({ name: rebuff.definition.name }).id;
  return getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === card);
};

describe('Rebuff the Wicked', () => {
  test('is supported and valid', () => {
    expect(rebuff.support.unparsed).toEqual([]);
    expect(rebuff.support.status).toBe('supported');
    expect(validateCard(rebuff.definition)).toEqual([]);
  });

  test('counters a spell when one of its targets is a permanent you control', () => {
    const g = table();
    g.act(1)
      .cast(two.name, {
        targets: [
          { name: bear.name, seat: 2 },
          { name: bear.name, seat: 0 },
        ],
      })
      .pay();
    g.act(1).pass();
    g.act(2).pass();
    expect(canCounter(g)).toBe(true);
    g.act(0)
      .cast(rebuff.definition.name, { targets: [two.name] })
      .pay();
    g.passAll();
    g.expect.zone(two.name, 'graveyard');
    expect(g.state.battlefield).toHaveLength(5);
    g.expect.invariants();
  });

  test("cannot be cast at a spell that targets only another player's permanent", () => {
    const g = table();
    g.act(1)
      .cast(two.name, { targets: [{ name: bear.name, seat: 2 }] })
      .pay();
    g.act(1).pass();
    g.act(2).pass();
    expect(canCounter(g)).toBe(false);
  });

  test('the spell is no longer a legal target once the permanent it aims at has left', () => {
    const g = table();
    g.act(1)
      .cast(two.name, { targets: [{ name: bear.name, seat: 0 }] })
      .pay();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0)
      .cast(rebuff.definition.name, { targets: [two.name] })
      .pay();
    g.act(0)
      .cast(bounce.name, { targets: [{ name: bear.name, seat: 0 }] })
      .pay();
    g.passAll();
    g.expect.zone(rebuff.definition.name, 'graveyard');
    g.expect.zone(two.name, 'graveyard');
    expect(g.events.some((e) => e.kind === 'countered')).toBe(false);
  });
});
