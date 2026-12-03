// Daretti, Scrap Savant (Lorehold Legacies deck): "−10: You get an emblem with "Whenever an artifact is put into your graveyard from the battlefield, return that card to the battlefield at
// the beginning of the next end step."" The REAL Oracle text (the golden corpus) goes through the grammar with no override and is played through applyAction. Pins: CR 114.1 to 114.5 (an
// emblem lives in the command zone and cannot be removed, so it outlives the planeswalker), 700.4 and 603.10a (the trigger looks back at the artifact as it left the battlefield), 603.7
// (the return is a delayed triggered ability), 400.7 (a card that left the graveyard before the end step is a new object and does not return), 404.1 and 108.3 ("your graveyard" is the
// graveyard of the owner), 110.2a (what returns enters under the control of the player who controls the ability), 111.7 (a token is not a card and does not return). CR text unverified
// (absent); the spells and artifacts are SYNTHETIC stand-ins.
import { readFileSync } from 'node:fs';
import { type Action, type CardDefinition, validateCard, type Zone } from '@commander-arena/engine';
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

const DARETTI = real('Daretti, Scrap Savant');
const DESTROY = parsed('SYNTHETIC Parsed Shatter', 'Instant', 'Destroy target artifact.', {
  manaCost: '{R}',
  colors: ['R'],
});
const EXILE_GY = parsed(
  'SYNTHETIC Parsed Cremate',
  'Instant',
  'Exile target card from a graveyard.',
  { manaCost: '{B}', colors: ['B'] },
);
const TREASURE_MAKER = parsed(
  'SYNTHETIC Parsed Treasure Maker',
  'Sorcery',
  'Create a Treasure token.',
  { manaCost: '{1}' },
);
const TRINKET = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '{T}: Add {C}.', {
  manaCost: '{1}',
});
const GADGET = parsed('SYNTHETIC Parsed Gadget', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const define = (b: ReturnType<typeof scenario>) =>
  b
    .define(DARETTI)
    .define(DESTROY)
    .define(EXILE_GY)
    .define(TREASURE_MAKER)
    .define(TRINKET)
    .define(GADGET);

type Seat = 0 | 1 | 2;

/** Seat 0 controls Daretti at 10 loyalty and has already made the emblem; seats 1 and 2 are opponents. */
function withEmblem(extra: { hand?: string[]; mine?: string[]; theirs?: string[] } = {}) {
  const g = define(scenario({ seats: 3 }))
    .seat(0)
    .library(...LIBRARY)
    .hand(...(extra.hand ?? []))
    .battlefield(DARETTI.name, { counters: { loyalty: 10 } })
    .battlefield(...(extra.mine ?? []), 'Mountain', 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .hand(EXILE_GY.name)
    .battlefield(...(extra.theirs ?? []), 'Swamp')
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).activate(DARETTI.name, { ability: 2 });
  g.passAll();
  return g;
}

const inZone = (g: ReturnType<typeof withEmblem>, name: string, zone: Zone, seat: Seat) =>
  g.find({ name, zone, seat }).length;

describe('Daretti, Scrap Savant: the emblem', () => {
  test('the card is valid', () => {
    expect(validateCard(DARETTI)).toEqual([]);
  });

  test('−10 gives its controller an emblem and Daretti goes to the graveyard (10 loyalty spent)', () => {
    const g = withEmblem();
    expect(g.state.seats[0]?.command.length).toBe(1);
    expect(g.state.seats[1]?.command.length).toBe(0);
    expect(g.state.seats[2]?.command.length).toBe(0);
    expect(inZone(g, DARETTI.name, 'graveyard', 0)).toBe(1);
    g.expect.invariants();
  });

  test('an artifact of mine that is destroyed returns at the beginning of the next end step, under my control', () => {
    const g = withEmblem({ hand: [DESTROY.name], mine: [TRINKET.name] });
    g.act(0).cast(DESTROY.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    expect(inZone(g, TRINKET.name, 'graveyard', 0)).toBe(1);
    expect(inZone(g, TRINKET.name, 'battlefield', 0)).toBe(0);
    g.advanceTo('end');
    g.passAll();
    expect(inZone(g, TRINKET.name, 'battlefield', 0)).toBe(1);
    expect(inZone(g, TRINKET.name, 'graveyard', 0)).toBe(0);
    const back = g.find({ name: TRINKET.name, zone: 'battlefield' })[0];
    expect(back?.controller).toBe(0);
    expect(back?.owner).toBe(0);
    g.expect.invariants();
  });

  test('two artifacts that die the same turn both return', () => {
    const g = withEmblem({ hand: [DESTROY.name, DESTROY.name], mine: [TRINKET.name, GADGET.name] });
    g.act(0).cast(`${DESTROY.name}[0]`, { targets: [TRINKET.name], pay: true });
    g.passAll();
    g.act(0).cast(`${DESTROY.name}[0]`, { targets: [GADGET.name], pay: true });
    g.passAll();
    expect(inZone(g, TRINKET.name, 'graveyard', 0)).toBe(1);
    expect(inZone(g, GADGET.name, 'graveyard', 0)).toBe(1);
    g.advanceTo('end');
    // Two delayed triggers at the same step: their controller orders them, as offered (CR 603.3b).
    if (g.state.pending?.kind === 'orderTriggers') {
      g.choose(0, g.legalActions(0)[0] as Action);
    }
    g.passAll();
    expect(inZone(g, TRINKET.name, 'battlefield', 0)).toBe(1);
    expect(inZone(g, GADGET.name, 'battlefield', 0)).toBe(1);
    g.expect.invariants();
  });

  test('an artifact exiled from my graveyard before the end step stays in exile (a new object, CR 400.7)', () => {
    const g = withEmblem({ hand: [DESTROY.name], mine: [TRINKET.name] });
    g.act(0).cast(DESTROY.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    expect(inZone(g, TRINKET.name, 'graveyard', 0)).toBe(1);
    g.pass(0);
    g.act(1).cast(EXILE_GY.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    expect(inZone(g, TRINKET.name, 'exile', 0)).toBe(1);
    g.advanceTo('end');
    g.passAll();
    expect(inZone(g, TRINKET.name, 'exile', 0)).toBe(1);
    expect(inZone(g, TRINKET.name, 'battlefield', 0)).toBe(0);
    g.expect.invariants();
  });

  test('an artifact of an opponent goes to their graveyard: it does not trigger the emblem', () => {
    const g = withEmblem({ hand: [DESTROY.name], theirs: [GADGET.name] });
    g.act(0).cast(DESTROY.name, { targets: [GADGET.name], pay: true });
    g.passAll();
    expect(inZone(g, GADGET.name, 'graveyard', 1)).toBe(1);
    g.advanceTo('end');
    g.passAll();
    expect(inZone(g, GADGET.name, 'graveyard', 1)).toBe(1);
    expect(inZone(g, GADGET.name, 'battlefield', 1)).toBe(0);
    expect(inZone(g, GADGET.name, 'battlefield', 0)).toBe(0);
    g.expect.invariants();
  });

  test('a Treasure token that dies is not a card: nothing returns', () => {
    const g = withEmblem({ hand: [TREASURE_MAKER.name, DESTROY.name] });
    g.act(0).cast(TREASURE_MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
    g.act(0).cast(DESTROY.name, { targets: ['Treasure'], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });
});
