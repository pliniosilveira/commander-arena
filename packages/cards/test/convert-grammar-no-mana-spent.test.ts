// "Whenever an opponent casts a spell, if no mana was spent to cast it, counter that spell." (Boromir, Warden of the Tower; Vexing Bauble). The REAL Oracle text of both (the golden
// corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 601.2h (the mana spent on the total cost, additional costs
// included: the rulings of Boromir), CR 603.4 (an intervening "if" is checked as the spell is cast and again as the ability resolves), CR 601.2f (a reduction can bring the cost to 0).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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
  return imported.definition;
}

const BOROMIR = real('Boromir, Warden of the Tower');
const BAUBLE = real('Vexing Bauble');
const LIB = Array.from({ length: 12 }, () => 'Island');

const FREE_GOLEM = parsed('SYNTHETIC NM Free Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{0}',
  power: '1',
  toughness: '1',
});
const BEAR = parsed('SYNTHETIC NM Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const KICKED_GOLEM = parsed(
  'SYNTHETIC NM Kicked Golem',
  'Artifact Creature — Golem',
  'Kicker {1}',
  {
    manaCost: '{0}',
    power: '1',
    toughness: '1',
  },
);
const BIG_GOLEM = parsed('SYNTHETIC NM Big Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const DISCOUNT = parsed(
  'SYNTHETIC NM Discount',
  'Artifact',
  'Creature spells you cast cost {3} less to cast.',
  { manaCost: '{1}' },
);

const DEFS = [BOROMIR, BAUBLE, FREE_GOLEM, BEAR, KICKED_GOLEM, BIG_GOLEM, DISCOUNT];

/** Seat 0 controls `watcher`; seat `caster` is active, has `field` and plenty of mana, and holds `hand`. */
function game(
  watcher: string,
  caster: 0 | 1,
  hand: readonly string[],
  field: readonly string[] = [],
) {
  let b = scenario({ seats: 2 });
  for (const def of DEFS) b = b.define(def);
  b = b
    .seat(0)
    .library(...LIB)
    .battlefield(watcher);
  if (caster === 1) b = b.seat(1).library(...LIB);
  for (const name of field) b = b.battlefield(name);
  b = b.battlefield('Forest', { count: 4 }).hand(...hand);
  if (caster === 0) b = b.seat(1).library(...LIB);
  return b.at('precombatMain', { active: caster, turn: 1 }).build();
}

describe('the cards read as a cast trigger with an intervening "if" of no mana spent (CR 603.4)', () => {
  test('both cards are valid and read the same trigger', () => {
    expect(validateCard(BOROMIR)).toEqual([]);
    expect(validateCard(BAUBLE)).toEqual([]);
    const trigger = BOROMIR.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'castSpell', by: 'opponent' },
      effect: { kind: 'counter', objects: { kind: 'triggerSubject' } },
      interveningIf: { kind: 'not', term: { kind: 'manaSpentAtLeast', count: 1 } },
    });
    const bauble = BAUBLE.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(bauble).toMatchObject({
      trigger: { kind: 'castSpell' },
      interveningIf: { kind: 'not', term: { kind: 'manaSpentAtLeast', count: 1 } },
    });
  });
});

describe('Boromir, Warden of the Tower: counter the spells of opponents cast without mana (CR 601.2h)', () => {
  test('an opponent casts a spell that costs {0}: the trigger counters it', () => {
    const g = game(BOROMIR.name, 1, [FREE_GOLEM.name]);
    g.act(1).cast(FREE_GOLEM.name, { pay: true });
    g.expect.stack(['Boromir, Warden of the Tower (ability)', FREE_GOLEM.name]);
    g.passAll();
    g.expect.zone(FREE_GOLEM.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('an opponent spends mana on the spell: the ability does not trigger', () => {
    const g = game(BOROMIR.name, 1, [BEAR.name]);
    g.act(1).cast(BEAR.name, { pay: true });
    g.expect.stack([BEAR.name]);
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 1 });
  });

  test('mana paid for an additional cost is mana spent: a kicked {0} spell is not countered (ruling)', () => {
    const g = game(BOROMIR.name, 1, [KICKED_GOLEM.name]);
    g.act(1).cast(KICKED_GOLEM.name, { kicked: true, pay: true });
    g.expect.stack([KICKED_GOLEM.name]);
    g.passAll();
    g.expect.zone(KICKED_GOLEM.name, 'battlefield', { seat: 1 });
  });

  test('the same {0} spell unkicked is countered', () => {
    const g = game(BOROMIR.name, 1, [KICKED_GOLEM.name]);
    g.act(1).cast(KICKED_GOLEM.name, { kicked: false, pay: true });
    g.passAll();
    g.expect.zone(KICKED_GOLEM.name, 'graveyard', { seat: 1 });
  });

  test('a cost reduced to nothing spends no mana: the spell is countered (CR 601.2f)', () => {
    const g = game(BOROMIR.name, 1, [BIG_GOLEM.name], [DISCOUNT.name]);
    g.act(1).cast(BIG_GOLEM.name, { pay: true });
    g.passAll();
    g.expect.zone(BIG_GOLEM.name, 'graveyard', { seat: 1 });
  });

  test("Boromir's controller's own free spells are not countered", () => {
    const g = game(BOROMIR.name, 0, [FREE_GOLEM.name]);
    g.act(0).cast(FREE_GOLEM.name, { pay: true });
    g.expect.stack([FREE_GOLEM.name]);
    g.passAll();
    g.expect.zone(FREE_GOLEM.name, 'battlefield', { seat: 0 });
  });
});

describe('Vexing Bauble: whenever a player casts a spell, the controller included', () => {
  test("its controller's own free spell is countered", () => {
    const g = game(BAUBLE.name, 0, [FREE_GOLEM.name]);
    g.act(0).cast(FREE_GOLEM.name, { pay: true });
    g.passAll();
    g.expect.zone(FREE_GOLEM.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell with mana spent on it resolves', () => {
    const g = game(BAUBLE.name, 0, [BEAR.name]);
    g.act(0).cast(BEAR.name, { pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
  });
});
