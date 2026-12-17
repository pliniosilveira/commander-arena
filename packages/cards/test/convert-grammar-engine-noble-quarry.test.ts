// Noble Quarry (Bestow): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction. "All creatures able to block this creature or enchanted creature do so." is a lure on the permanent itself and on the creature it enchants: bestowed it is an Aura
// and not a creature, so its host is the lure; unattached it is a creature with no host. Pins: CR 509.1c (Declare Blockers Step), CR 702.103b and 702.103f (Bestow), CR 303.4b
// (Enchantments).
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  type DeclareBlockersDecision,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const QUARRY = real('Noble Quarry');
const NAME = QUARRY.name;
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

const blockersDecision = (g: ScenarioGame): DeclareBlockersDecision => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
  return d;
};

function toBlockers(g: ScenarioGame, attacker: string): ScenarioGame {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker, target: { player: 1 } }]);
  g.advanceTo('declareBlockers');
  return g;
}

test('the card is valid and lowers to a bestow cost, a lure on itself and its host, and a boost of its host', () => {
  expect(validateCard(QUARRY)).toEqual([]);
  const face = QUARRY.faces[0];
  expect(face?.alternativeCosts).toEqual([
    { kind: 'bestow', cost: [{ kind: 'mana', symbols: ['5', 'G'] }] },
  ]);
  expect(face?.abilities).toContainEqual({
    kind: 'static',
    static: {
      kind: 'restriction',
      subject: { kind: 'attached', types: ['creature'], andThis: true },
      restriction: 'mustBeBlockedByAll',
    },
  });
});

describe('bestowed on a creature (CR 702.103b)', () => {
  const build = () =>
    scenario()
      .define(QUARRY)
      .seat(0)
      .hand(NAME)
      .battlefield('Forest', { count: 6 })
      .battlefield(BEARS, { label: 'host' })
      .seat(1)
      .battlefield(BEARS, { label: 'd0' })
      .battlefield(BEARS, { label: 'd1' })
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0 })
      .build();

  test('the host gets +1/+1 and every creature able to block it must', () => {
    const g = build();
    g.act(0).cast(NAME, { alternative: 'bestow', targets: ['host'], pay: true });
    g.passAll();
    g.expect.attached(NAME, 'host');
    g.expect.pt('host', 3, 3);
    toBlockers(g, 'host');
    expect(blockersDecision(g).attackers[0]?.mustBeBlockedByAll).toBe(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'host' }]).ok).toBe(false);
    g.act(1).declareBlockers(['d0', 'd1'].map((blocker) => ({ blocker, attacker: 'host' })));
    g.expect.invariants();
  });

  test('the host dies: it stays on the battlefield as a 1/1 creature (CR 702.103f)', () => {
    const g = build();
    g.act(0).cast(NAME, { alternative: 'bestow', targets: ['host'], pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: ['host'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(g.object(NAME).attachedTo).toBeNull();
    g.expect.pt(NAME, 1, 1);
    g.expect.invariants();
  });
});

test('cast as a creature: every creature able to block it must', () => {
  const g = scenario()
    .define(QUARRY)
    .seat(0)
    .battlefield(NAME)
    .battlefield(BEARS, { label: 'other' })
    .seat(1)
    .battlefield(BEARS, { label: 'd0' })
    .battlefield(BEARS, { label: 'd1' })
    .at('precombatMain', { active: 0 })
    .build();
  toBlockers(g, NAME);
  expect(blockersDecision(g).attackers[0]?.mustBeBlockedByAll).toBe(true);
  expect(g.act(1).try.declareBlockers([{ blocker: 'd1', attacker: NAME }]).ok).toBe(false);
  g.act(1).declareBlockers(['d0', 'd1'].map((blocker) => ({ blocker, attacker: NAME })));
  g.expect.invariants();
});

test('another creature of its controller is not a lure', () => {
  const g = scenario()
    .define(QUARRY)
    .seat(0)
    .battlefield(NAME)
    .battlefield(BEARS, { label: 'other' })
    .seat(1)
    .battlefield(BEARS, { label: 'd0' })
    .at('precombatMain', { active: 0 })
    .build();
  toBlockers(g, 'other');
  expect(blockersDecision(g).attackers[0]?.mustBeBlockedByAll).toBeUndefined();
  expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
});
