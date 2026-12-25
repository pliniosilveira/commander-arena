// Collective Voyage, Veteran Explorer, Oath of Druids, Hushwing Gryff and Ludevic, Necro-Alchemist (issue 226, Stalwart Unity). The REAL Oracle texts (the golden corpus's
// golden.jsonl) go through the grammar with no override and are played at a table of three seats. Pins: CR 101.4, 115.1, 207.2c, 603.6a, 604.1, 608.2b, 608.2c, 701.23.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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

const VOYAGE = real('Collective Voyage');
const EXPLORER = real('Veteran Explorer');
const OATH = real('Oath of Druids');
const GRYFF = real('Hushwing Gryff');
const LUDEVIC = real('Ludevic, Necro-Alchemist');
const CARDS = [VOYAGE, EXPLORER, OATH, GRYFF, LUDEVIC];

const LANDS = ['Plains', 'Island', 'Forest', 'Swamp'];
const BEARS = 'Grizzly Bears';

const base = () => CARDS.reduce((s, card) => s.define(card), scenario({ seats: 3 }));

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Collective Voyage', () => {
  test('every player searches for up to the total mana paid and the lands enter tapped', () => {
    const g = base()
      .seat(0)
      .hand(VOYAGE.name)
      .battlefield('Forest', 'Forest')
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .seat(2)
      .library(...LANDS)
      .at('precombatMain')
      .build();
    g.act(0).cast(VOYAGE.name).pay();
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    for (const seat of [0, 1, 2] as const) {
      expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat, max: 1 });
      g.act(seat).chooseCards('Swamp');
    }
    expect(g.state.battlefield).toHaveLength(5);
    for (const id of g.state.battlefield) expect(g.state.objects[id]?.tapped).toBe(true);
  });
});

describe('Veteran Explorer', () => {
  test('as it dies each player may search for two basic lands', () => {
    const g = base()
      .seat(0)
      .battlefield(EXPLORER.name, 'Mountain')
      .hand('Lightning Bolt')
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .seat(2)
      .library(...LANDS)
      .at('precombatMain')
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [EXPLORER.name], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('Plains', 'Swamp');
    g.act(1).decline();
    g.act(2).accept();
    g.act(2).chooseCards();
    expect(g.state.battlefield).toHaveLength(3);
  });
});

describe('Oath of Druids', () => {
  test('the upkeep player behind on creatures reveals to a creature', () => {
    const g = base()
      .seat(0)
      .battlefield(OATH.name, BEARS, BEARS)
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Forest', 'Serra Angel', 'Plains')
      .seat(2)
      .battlefield(BEARS)
      .library('Island', 'Island')
      .at('end')
      .build();
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'targets', seat: 1, forController: 0 });
    g.act(1).chooseTargets({ player: 2 });
    g.passAll();
    g.act(1).accept();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    expect(g.state.seats[1]?.graveyard).toHaveLength(2);
  });
});

describe('Hushwing Gryff', () => {
  test('the creature that enters with it on the battlefield triggers nothing', () => {
    const g = base()
      .seat(0)
      .battlefield(GRYFF.name, 'Plains')
      .hand('SYNTHETIC Arriver', 'Forest')
      .library('Island', 'Island')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain')
      .build();
    g.act(0).playLand('Forest');
    g.act(0).cast('SYNTHETIC Arriver', { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.life(0, 40);
  });
});

describe('Ludevic, Necro-Alchemist', () => {
  test('after a player other than the controller lost life, the player whose end step it is may draw', () => {
    const g = base()
      .seat(0)
      .battlefield(LUDEVIC.name, 'Mountain')
      .hand('Lightning Bolt')
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .seat(2)
      .library('Island', 'Island')
      .at('precombatMain')
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.expect.handSize(0, 1);
  });
});
