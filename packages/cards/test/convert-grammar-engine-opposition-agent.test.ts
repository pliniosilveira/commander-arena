// Opposition Agent. The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// Pins: CR 723.2, 723.5 (the controller of the Agent chooses the cards an opponent finds while searching), CR 701.23 (the search), CR 609.4b (the cards exiled may be cast with mana of any
// color), CR 604.1 (both lines are static abilities). The searching card is the SYNTHETIC Instant Tutor of the engine fixtures.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { SYNTHETIC_OPPOSITION_AGENT_LIST, scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const agent = real('Opposition Agent');
const TUTOR = 'SYNTHETIC Instant Tutor';

describe('Opposition Agent is valid and supported', () => {
  test('flash and the two static abilities', () => {
    expect(validateCard(agent)).toEqual([]);
    const abilities = agent.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => (a.kind === 'static' ? a.static.kind : a.kind))).toEqual([
      'keyword',
      'controlOpponentsSearching',
      'opponentSearchExiles',
    ]);
  });
});

describe('played in a game', () => {
  const board = () => {
    const b = scenario({ seats: 3 }).define(agent);
    for (const card of SYNTHETIC_OPPOSITION_AGENT_LIST) b.define(card);
    return b
      .seat(0)
      .battlefield(agent.name, 'Mountain', 'Mountain')
      .seat(1)
      .hand(TUTOR)
      .battlefield('Island')
      .library('Forest', { label: 'forest' })
      .library('Grizzly Bears', { label: 'bears' })
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .seat(2)
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  };

  test('an opponent’s tutor is decided by seat 0, and the card is exiled and castable with mana of any color', () => {
    const g = board();
    g.act(1).cast(TUTOR, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a search choice');
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
    expect(d.foundExiled).toEqual([0]);
    g.act(0).chooseCards('bears');
    expect(g.find({ name: 'Grizzly Bears', zone: 'exile', seat: 1 })).toHaveLength(1);
    g.expect.handSize(1, 0);
    // The permission names seat 0 alone, and lets it spend mana of any color.
    const permissions = g.state.continuousEffects.filter((e) => e.change.kind === 'playPermission');
    expect(
      permissions.map((e) => (e.change.kind === 'playPermission' ? e.change.seat : -1)),
    ).toEqual([0]);
    expect(
      permissions.every(
        (e) => e.change.kind === 'playPermission' && e.change.anyManaColor === true,
      ),
    ).toBe(true);
  });
});
