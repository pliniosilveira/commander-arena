// Paradigm (Restoration Seminar, REAL Oracle text as the deck support issue gave it): the keyword with its reminder text goes through the grammar as a card with no override, and the
// card is played through applyAction on three seats. The behaviour of the keyword itself is pinned in the engine's scenario-xx-paradigm.test.ts. The Comprehensive Rules text was not
// available, so no rule number of Paradigm is cited.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const NAME = 'Restoration Seminar';
const record = JSON.stringify({
  oracleId: '00000000-0000-4000-8000-0000000000aa',
  name: NAME,
  layout: 'normal',
  colorIdentity: ['W'],
  edhrecRank: null,
  faces: [
    {
      name: NAME,
      manaCost: '{5}{W}{W}',
      typeLine: 'Sorcery — Lesson',
      oracleText:
        'Return target nonland permanent card from your graveyard to the battlefield.\nParadigm (Then exile this spell. After you first resolve a spell with this name, you may cast a copy of it from exile without paying its mana cost at the beginning of each of your first main phases.)',
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      colors: ['W'],
    },
  ],
  source: 'test',
  acceptance: true,
});

function seminar(): CardDefinition {
  const card = parseGolden(record)[0];
  if (card === undefined) throw new Error('no card');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
}

describe('Restoration Seminar is read', () => {
  test('the keyword is paradigm and the spell returns a nonland permanent card from the graveyard of its controller', () => {
    const face = seminar().faces[0];
    expect(face?.abilities).toEqual([{ kind: 'keyword', keyword: { kind: 'paradigm' } }]);
    expect(face?.subtypes).toEqual(['Lesson']);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'moveToZone',
      to: 'battlefield',
      controller: 'you',
    });
  });

  test('the keyword is refused on a creature', () => {
    const def = seminar();
    const bad = {
      ...def,
      faces: [{ ...def.faces[0], types: ['creature'], power: 1, toughness: 1 }],
    } as never;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

function game() {
  return scenario({ seats: 3 })
    .define(seminar())
    .seat(0)
    .hand(NAME)
    .graveyard(BEARS, SPIDER)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(0)
    .at('precombatMain')
    .build();
}

describe('Restoration Seminar is played', () => {
  test('it returns a card, is exiled, and its copy is offered at the next first main phase of its controller', () => {
    const g = game();
    g.act(0).cast(NAME, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.noObject(NAME, { zone: 'graveyard' });
    do {
      g.advanceTo('precombatMain', { turn: 'next' });
    } while (g.state.turn.activeSeat !== 0);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected the cast question, got ${d?.kind}`);
    g.act(0).choose({ kind: 'chooseCards', objects: [...d.legal] });
    // The copy is cast with its target chosen as any cast: the other card of the graveyard.
    const t = g.state.pending;
    if (t?.kind === 'targets') {
      const first = t.specs[0]?.legal[0];
      if (first === undefined || first.kind !== 'object') throw new Error('no target');
      g.act(0).choose({
        kind: 'chooseTargets',
        targets: [{ kind: 'object', id: first.id, specId: t.specs[0]?.specId ?? '' }],
      });
    }
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});
