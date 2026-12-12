// The Aura of Courage deck, group A: the REAL Oracle text of Mishra's Factory (the corpus's golden.jsonl, taken from issue 182) goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction. Pins: CR 205.1b (still a land), CR 611.2a (until end of turn), CR 613.1d (types), CR 613.4b (base power and
// toughness).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function card(name: string, text?: string) {
  const found = GOLDEN.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const [face] = found.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  const source = text === undefined ? found : { ...found, faces: [{ ...face, oracleText: text }] };
  return importCard(fromGoldenCard(source), undefined, NO_OVERRIDES);
}

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const imported = card(name);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FACTORY = "Mishra's Factory";

describe("Mishra's Factory: a land that becomes a 2/2 Assembly-Worker artifact creature until end of turn", () => {
  const factory = real(FACTORY);
  const start = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(factory)
      .battlefield(FACTORY, { tapped: false })
      .battlefield('Forest', 'Forest')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('paying {1} makes it a 2/2 artifact creature that is still a land', () => {
    const g = start();
    g.act(0).activate(FACTORY, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(FACTORY, { types: ['land', 'artifact', 'creature'] });
    g.expect.pt(FACTORY, 2, 2);
    g.expect.invariants();
  });

  test('the effect ends with the turn (CR 611.2a)', () => {
    const g = start();
    g.act(0).activate(FACTORY, { ability: 1, pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(FACTORY, { types: ['land'] });
  });
});

describe("texts that are not Mishra's Factory are dropped, never half run (SYNTHETIC)", () => {
  const lines = [
    "{1}: ~ becomes a 2/2 Assembly-Worker artifact creature until your next turn. It's still a land.",
    '{1}: ~ becomes a 2/2 Assembly-Worker artifact creature until end of turn.',
    "{1}: Target land becomes a 2/2 Assembly-Worker artifact creature until end of turn. It's still a land.",
  ];
  for (const text of lines) {
    test(text, () => {
      expect(card(FACTORY, text).support.status).toBe('unsupported');
    });
  }
});

const ROBE = 'Robe of Stars';

describe('Robe of Stars: {1}{W}: the equipped creature phases out (CR 702.26a)', () => {
  const robe = real(ROBE);
  test('the creature it is attached to phases out, and the Equipment with it', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(robe)
      .battlefield('Grizzly Bears')
      .battlefield(ROBE, { attachedTo: 'Grizzly Bears' })
      .battlefield('Plains', 'Plains')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(ROBE, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'phased');
    g.expect.invariants();
  });
});

const AVENGER = 'Holy Avenger';
describe('Holy Avenger: combat damage by the equipped creature may put an Aura card from the hand onto it', () => {
  const imported = card(AVENGER);
  test('the real card is read', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
  const avenger = real(AVENGER);
  const curiosity = real('Curiosity');
  const board = (hand: readonly string[]) =>
    scenario()
      .seat(0)
      .life(20)
      .define(avenger)
      .define(curiosity)
      .hand(...hand)
      .battlefield('Grizzly Bears')
      .battlefield(AVENGER, { attachedTo: 'Grizzly Bears' })
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  test('combat damage by the equipped creature puts the Aura from the hand onto the battlefield attached to it (CR 303.4f)', () => {
    const g = board(['Curiosity']);
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('firstStrikeDamage', { attack: false });
    g.passAll();
    g.act(0).accept();
    g.expect.zone('Curiosity', 'battlefield');
    g.expect.attached('Curiosity', 'Grizzly Bears');
    g.expect.invariants();
  });
  for (const text of [
    'Whenever equipped creature deals combat damage, you may put an Equipment card from your hand onto the battlefield attached to it.',
    'Whenever equipped creature deals combat damage, you may put an Aura card from your graveyard onto the battlefield attached to it.',
  ]) {
    test(`SYNTHETIC: ${text}`, () => {
      expect(card(AVENGER, text).support.status).toBe('unsupported');
    });
  }
});

const PLAX = 'Shielding Plax';
describe("Shielding Plax: the Aura's controller's opponents can't target the enchanted creature (CR 115.1, 303.4b)", () => {
  const plax = real(PLAX);
  const board = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(plax)
      .battlefield('Grizzly Bears')
      .battlefield(PLAX, { attachedTo: 'Grizzly Bears' })
      .battlefield('Mountain', 'Mountain')
      .hand('Lightning Bolt')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .battlefield('Mountain', 'Mountain')
      .hand('Lightning Bolt')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the Aura controller can target it', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard');
  });

  test('an opponent of the Aura controller cannot target it', () => {
    const g = board();
    g.act(0).pass();
    expect(() =>
      g.act(1).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true }),
    ).toThrow();
  });
});
