// Demonic Consultation, Tainted Pact, Agadeem's Awakening // Agadeem, the Undercrypt and Tibalt's Trickery: the REAL Oracle texts (golden.jsonl) go through the grammar with no
// override and are played through applyAction. Pins: CR 201.4, 401.4, 701.13, 701.20a (the reveal until the chosen name), CR 201.2 and 608.2d (the loop of Tainted Pact).
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const CONSULT = real('Demonic Consultation');
const PACT = real('Tainted Pact');

const names = (g: ScenarioGame, ids: readonly ObjectId[]): string[] =>
  ids.map((id) => {
    const card = g.state.cards[g.state.objects[id]?.card ?? ''];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });
const zone = (g: ScenarioGame, seat: number, z: 'library' | 'hand' | 'graveyard'): string[] =>
  names(g, g.state.seats[seat]?.[z] ?? []);
const exiled = (g: ScenarioGame): string[] => names(g, g.state.exile);

describe('Demonic Consultation', () => {
  const SIX = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];
  const game = (...rest: string[]) =>
    scenario({ seats: 3 })
      .define(CONSULT)
      .seat(0)
      .battlefield('Swamp')
      .hand(CONSULT.name)
      .library(...SIX, ...rest)
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();
  const castAndName = (g: ScenarioGame, name: string) => {
    g.act(0).cast(CONSULT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption(name);
  };

  test('exiles six, reveals until the named card, takes it and exiles the rest revealed', () => {
    const g = game('Mountain', 'Forest', 'Island', 'Grizzly Bears');
    castAndName(g, 'Island');
    expect(zone(g, 0, 'hand')).toEqual(['Island']);
    expect(exiled(g)).toEqual([...SIX, 'Mountain', 'Forest']);
    expect(zone(g, 0, 'library')).toEqual(['Grizzly Bears']);
  });

  test('a name that is not found exiles the whole library', () => {
    const g = game('Mountain', 'Forest');
    castAndName(g, 'Black Lotus');
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(zone(g, 0, 'library')).toEqual([]);
    expect(exiled(g)).toHaveLength(8);
    expect(g.state.seats[1]?.library).toHaveLength(1);
  });

  test('the named card among the top six is exiled with them', () => {
    const g = game('Forest');
    castAndName(g, 'Plains');
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(exiled(g)).toHaveLength(7);
  });
});

describe('Tainted Pact', () => {
  const game = (...library: string[]) => {
    const g = scenario({ seats: 3 })
      .define(PACT)
      .seat(0)
      .battlefield('Swamp', 'Swamp')
      .hand(PACT.name)
      .library(...library)
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();
    g.act(0).cast(PACT.name, { pay: true });
    g.passAll();
    return g;
  };

  test('declining exiles the next card; accepting takes it and ends the loop', () => {
    const g = game('Plains', 'Island', 'Forest', 'Mountain');
    g.act(0).decline();
    g.act(0).accept();
    expect(zone(g, 0, 'hand')).toEqual(['Island']);
    expect(exiled(g)).toEqual(['Plains']);
    expect(zone(g, 0, 'library')).toEqual(['Forest', 'Mountain']);
  });

  test('a second card with a name already exiled ends it, and nothing is taken', () => {
    const g = game('Plains', 'Island', 'Plains', 'Mountain');
    g.act(0).decline();
    g.act(0).decline();
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(exiled(g)).toEqual(['Plains', 'Island', 'Plains']);
    expect(zone(g, 0, 'library')).toEqual(['Mountain']);
  });

  test('an empty library ends it, and nobody loses for that', () => {
    const g = game('Plains');
    g.act(0).decline();
    expect(exiled(g)).toEqual(['Plains']);
    expect(g.state.seats[0]?.hasLost).toBe(false);
    expect(g.state.resolution).toBeNull();
  });
});
