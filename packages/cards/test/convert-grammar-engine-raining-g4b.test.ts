// Raining Cats and Dogs deck, group G4b (issue 147): Pack Leader; Lion Sash; Showdown of the Skalds. The real cards go through the grammar with no override, are validated and are
// played through applyAction on a table of three seats. Pins CR 615.1 and 514.2 ("prevent all combat damage that would be dealt this turn to Dogs you control": a shield for the
// group, read as each damage event would happen), CR 608.2c and 110.1 ("if it was a permanent card" of the card the first sentence exiled), CR 603.7 and 603.3d ("whenever you
// cast a spell this turn" as a delayed ability whose own target is chosen as it goes on the stack).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LEADER = real('Pack Leader');
const SASH = real('Lion Sash');
const SHOWDOWN = real('Showdown of the Skalds');
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const DOG = 'Isamaru, Hound of Konda';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the three cards are supported and validate', () => {
  test.each([LEADER, SASH, SHOWDOWN])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Pack Leader', () => {
  const board = (defenders: readonly string[]) => {
    let b = scenario({ seats: 3 })
      .define(LEADER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(LEADER.name)
      .battlefield(DOG)
      .battlefield(GOBLIN)
      .seat(1)
      .library(...LIBRARY);
    for (const d of defenders) b = b.battlefield(d);
    return b
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('another Dog gets +1/+1', () => {
    board([]).expect.pt(DOG, 3, 3);
  });

  test('the Dogs take no combat damage the turn it attacks; a creature that is not a Dog does', () => {
    const g = board([BEARS, BEARS]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([LEADER.name, GOBLIN], { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: { name: BEARS, nth: 0 }, attacker: LEADER.name },
      { blocker: { name: BEARS, nth: 1 }, attacker: GOBLIN },
    ]);
    g.advanceTo('postcombatMain');
    g.expect.damage(LEADER.name, 0);
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
  });

  test('a Dog that did not attack is covered too', () => {
    const g = board([BEARS]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(LEADER.name, { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: LEADER.name }]);
    g.advanceTo('postcombatMain');
    g.expect.damage(DOG, 0);
    g.expect.damage(LEADER.name, 0);
  });
});

describe('Lion Sash', () => {
  const board = (graveyard: readonly string[]) =>
    scenario({ seats: 3 })
      .define(SASH)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SASH.name)
      .battlefield('Plains')
      .battlefield('Plains')
      .seat(1)
      .library(...LIBRARY)
      .graveyard(...graveyard)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('exiling a permanent card puts a +1/+1 counter on it', () => {
    const g = board([BEARS]);
    g.act(0).activate(SASH.name, { targets: [{ name: BEARS, zone: 'graveyard' }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.counters(SASH.name, { '+1/+1': 1 });
    g.expect.pt(SASH.name, 2, 2);
  });

  test('a land card is a permanent card too', () => {
    const g = board(['Plains']);
    g.act(0).activate(SASH.name, {
      targets: [{ name: 'Plains', zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    g.expect.counters(SASH.name, { '+1/+1': 1 });
  });

  test('an instant card is exiled and gives no counter', () => {
    const g = board([BOLT]);
    g.act(0).activate(SASH.name, { targets: [{ name: BOLT, zone: 'graveyard' }], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.counters(SASH.name, {});
  });

  test('the equipped creature gets +1/+1 for each +1/+1 counter on the Equipment', () => {
    const g = scenario({ seats: 3 })
      .define(SASH)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SASH.name, { counters: { '+1/+1': 3 }, attachedTo: BEARS })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(BEARS, 5, 5);
  });
});

describe('Showdown of the Skalds', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SHOWDOWN)
      .seat(0)
      .hand(BEARS, BOLT)
      .library(...LIBRARY)
      .battlefield(SHOWDOWN.name, { counters: { lore: 1 } })
      .battlefield(GOBLIN)
      .battlefield('Mountain')
      .battlefield('Mountain')
      .battlefield('Forest')
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('upkeep', { active: 0, turn: 1 })
      .build();

  test('chapter II: each spell you cast this turn puts a +1/+1 counter on a creature you control', () => {
    const g = board();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.counters(SHOWDOWN.name, { lore: 2 });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.counters(GOBLIN, { '+1/+1': 1 });
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(GOBLIN, { '+1/+1': 2 });
  });
});
