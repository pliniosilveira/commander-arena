// The Maestros Massacre deck (issue 173), group 1: Casualty and copying a spell. The REAL Oracle text of each card (the golden corpus) goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 702.153a and 702.153b
// (Casualty: an optional sacrifice as the spell is cast, one question for each instance, and when it is paid the spell is copied, with new targets possible), CR 603.4 and 603.12
// (the reflexive trigger), CR 707.10 and 707.10c (a copy is not cast; its controller chooses its new targets), CR 614.1a and 614.5 (Twinning Staff), CR 603.2 (Parnesse).
import { readFileSync } from 'node:fs';
import { type CardDefinition, type GameObject, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const GOBLIN = 'Raging Goblin'; // 1/1
const SPIDER = 'Giant Spider'; // 2/4
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

const copiesOf = (g: ScenarioGame): GameObject[] =>
  g.state.stack
    .map((id) => g.state.objects[id])
    .filter((o): o is GameObject => o?.copyOf !== undefined);

describe('A Little Chat (CR 702.153a: Casualty 1)', () => {
  const chat = real('A Little Chat');

  test('the card is valid and has the keyword', () => {
    expect(validateCard(chat)).toEqual([]);
    expect(chat.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'casualty', count: 1 },
    });
  });

  const board = (creatures: readonly string[]) =>
    scenario()
      .define(chat)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(chat.name)
      .battlefield('Island', 'Island', 'Island', ...creatures)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  test('as it is cast the caster may sacrifice a creature, asked once the mana is paid, none allowed', () => {
    const g = board([BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, min: 0, max: 1 });
    expect(d.legal).toHaveLength(2);
  });

  test('sacrificing a creature copies the spell: the trigger goes above it and the copy is not cast', () => {
    const g = board([BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // The spell and, above it, the reflexive trigger (CR 603.12).
    expect(g.state.stack).toHaveLength(2);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
    expect(copiesOf(g)[0]?.controller).toBe(0);
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(1);
    g.expect.invariants();
  });

  test('sacrificing none: no trigger and no copy', () => {
    const g = board([BEARS]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents();
    expect(g.state.stack).toHaveLength(1);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('nothing is asked when no creature has the power', () => {
    const g = board([]);
    g.act(0).cast(chat.name, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('cancelling takes the whole cast back (CR 733)', () => {
    const g = board([BEARS]);
    const before = g.positionHash();
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).cancel();
    g.expect.position(before);
  });
});

describe('Anhelo, the Painter (CR 702.153a, 601.2i, 613.1f)', () => {
  const anhelo = real('Anhelo, the Painter');
  const chat = real('A Little Chat');
  const BOLT = 'Lightning Bolt';

  test('the card is valid and what the grammar writes is a grant to the first instant or sorcery each turn', () => {
    expect(validateCard(anhelo)).toEqual([]);
    expect(anhelo.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'deathtouch' } },
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordToSpells',
          keyword: { kind: 'casualty', count: 2 },
          what: {
            controller: 'you',
            firstOfTypeThisTurn: true,
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
        },
      },
    ]);
  });

  const board = (hand: readonly string[], creatures: readonly string[]) =>
    scenario()
      .define(anhelo)
      .define(chat)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(...hand)
      .battlefield(anhelo.name, 'Island', 'Island', 'Island', 'Mountain', 'Mountain', ...creatures)
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  test('the first instant or sorcery spell asks for the sacrifice (power 2 or greater) and is copied', () => {
    const g = board([BOLT], [BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    // Anhelo has power 1: only the Bears have the power.
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, min: 0, max: 1 });
    expect(d.legal).toHaveLength(1);
    g.act(0).choosePermanents(BEARS);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('the second one that turn is not asked', () => {
    const g = board([BOLT, 'Divination'], [BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents();
    g.pass();
    g.pass();
    g.act(0).cast('Divination', { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('a creature spell is not given casualty', () => {
    const g = board([GOBLIN], [BEARS]);
    g.act(0).cast(GOBLIN, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a spell with casualty of its own has both instances: one sacrifice for each, one copy for each', () => {
    const g = board([chat.name], [BEARS, SPIDER]);
    g.act(0).cast(chat.name, { pay: true });
    // Instance one: Casualty 1 printed (power 1 or greater): any of the three creatures (Anhelo has power 1).
    const first = g.state.pending;
    if (first?.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
    expect(first.legal).toHaveLength(3);
    g.act(0).choosePermanents(BEARS);
    // Instance two: Casualty 2 from Anhelo: the creature sacrificed is gone and Anhelo has too little power.
    const second = g.state.pending;
    if (second?.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
    expect(second.legal).toHaveLength(1);
    g.act(0).choosePermanents(SPIDER);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    // One trigger copies the spell twice.
    expect(g.state.stack).toHaveLength(2);
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(2);
    g.expect.invariants();
  });

  test('only one of the two instances paid: one copy', () => {
    const g = board([chat.name], [BEARS]);
    g.act(0).cast(chat.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    // No creature is left with the power for the second instance, so it is not asked.
    expect(g.state.pending?.kind).toBe('priority');
    g.pass();
    g.pass();
    expect(copiesOf(g)).toHaveLength(1);
  });
});
