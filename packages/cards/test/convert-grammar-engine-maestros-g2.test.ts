// Casting from other zones (deck support issue 173, group G2): Kess, Dissident Mage; Squee, the Immortal; Skyclave Shade; Syrix, Carrier of the Flame; Cryptic Pursuit; Smuggler's Buggy.
// The REAL Oracle text of the acceptance cards (fixtures/corpus/golden.jsonl) goes through the grammar as a card with no override, reads as supported, validates and is played through the
// engine, so the nodes the parser writes for the real text are what the engine runs. Helper cards are the engine's fixtures or marked SYNTHETIC.
// Pins: CR 601.2 (casting from a zone an effect permits), CR 400.7 (a card that changes zones is a new object), CR 603.10a (leaves-the-battlefield triggers look back),
// CR 603.4 (intervening "if"), CR 118.9 (cast without paying its mana cost), CR 608.2g (cast as an ability resolves), CR 701.40a (manifest), CR 702.75a (Hideaway). Rule text unchecked
// against docs/rules (the CR file was not read in this session).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the fixture`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'];

const KESS = real('Kess, Dissident Mage');
const SQUEE = real('Squee, the Immortal');
const SHADE = real('Skyclave Shade');
const SYRIX = real('Syrix, Carrier of the Flame');
const PURSUIT = real('Cryptic Pursuit');
const BUGGY = real("Smuggler's Buggy");

/** Seats 1.. get a library so that nobody decks. */
function others(b: ReturnType<typeof scenario>, seats: number) {
  let c = b;
  for (let s = 1; s < seats; s++) c = c.seat(s as 1 | 2 | 3).library(...FILLER);
  return c;
}

test('every card reads as supported and is valid', () => {
  for (const card of [KESS, SQUEE, SHADE, SYRIX, PURSUIT, BUGGY]) {
    expect(validateCard(card), card.name).toEqual([]);
  }
});

describe('Squee, the Immortal', () => {
  const game = (zone: 'graveyard' | 'exile' | 'hand', seats: 2 | 3 | 4 = 2) => {
    const b = scenario({ seats })
      .define(SQUEE)
      .seat(0)
      .battlefield('Mountain', 'Mountain', 'Mountain');
    const c =
      zone === 'graveyard'
        ? b.graveyard(SQUEE.name)
        : zone === 'exile'
          ? b.exile(SQUEE.name)
          : b.hand(SQUEE.name);
    return others(c.library(...FILLER), seats)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test.each(['graveyard', 'exile'] as const)('it is cast from %s', (zone) => {
    const g = game(zone);
    g.act(0).cast(SQUEE.name, { pay: true });
    g.passAll();
    g.expect.zone(SQUEE.name, 'battlefield', { seat: 0 });
  });

  test.each([3, 4] as const)('with %i seats only its owner may cast it', (seats) => {
    const g = game('graveyard', seats);
    g.expect.legal(0, { cast: SQUEE.name });
    for (let s = 1; s < seats; s++) {
      expect(g.legalActions(s as 1 | 2 | 3).filter((a) => a.kind === 'castSpell')).toEqual([]);
    }
  });
});

describe('Kess, Dissident Mage', () => {
  const game = (graveyard: readonly string[], seats: 2 | 3 | 4 = 2) => {
    let b = scenario({ seats })
      .define(KESS)
      .seat(0)
      .battlefield(KESS.name, 'Mountain', 'Island', 'Island', 'Island');
    for (const name of graveyard) b = b.graveyard(name);
    b = b.library(...FILLER);
    return others(b, seats).at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('an instant is cast from the graveyard and exiled instead of returning to it', () => {
    const g = game([BOLT]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('only one spell per turn, and a creature card cannot be cast this way', () => {
    const g = game([BOLT, 'Divination', BEARS]);
    g.expect.illegal(0, { cast: BEARS });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: 'Divination' });
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.legal(0, { cast: 'Divination' });
  });

  test.each([3, 4] as const)("with %i seats the permission is the controller's alone", (seats) => {
    const g = game([BOLT], seats);
    g.expect.legal(0, { cast: BOLT });
    for (let s = 1; s < seats; s++) {
      expect(g.legalActions(s as 1 | 2 | 3).filter((a) => a.kind === 'castSpell')).toEqual([]);
    }
  });
});

describe('Skyclave Shade', () => {
  const game = (seats: 2 | 3 | 4 = 2, active: 0 | 1 = 0) => {
    const b = scenario({ seats })
      .define(SHADE)
      .seat(0)
      .graveyard(SHADE.name)
      .hand('Swamp')
      .battlefield('Swamp', 'Swamp')
      .library(...FILLER);
    return others(b, seats).at('precombatMain', { active, turn: 3 }).build();
  };

  test('a land entering on your turn lets you cast it from the graveyard this turn', () => {
    const g = game();
    g.expect.illegal(0, { cast: SHADE.name });
    g.act(0).playLand('Swamp');
    g.passAll(); // the landfall trigger resolves
    g.act(0).accept();
    g.expect.legal(0, { cast: SHADE.name });
    g.act(0).cast(SHADE.name, { pay: true });
    g.passAll();
    g.expect.zone(SHADE.name, 'battlefield', { seat: 0 });
  });

  test('declined, it stays uncastable', () => {
    const g = game();
    g.act(0).playLand('Swamp');
    g.passAll();
    g.act(0).decline();
    g.expect.illegal(0, { cast: SHADE.name });
  });

  test('the permission ends with the turn', () => {
    const g = game();
    g.act(0).playLand('Swamp');
    g.passAll();
    g.act(0).accept();
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.illegal(0, { cast: SHADE.name });
  });

  test.each([3, 4] as const)('with %i seats a land of another seat does nothing', (seats) => {
    const g = game(seats);
    g.expect.illegal(0, { cast: SHADE.name });
    g.act(0).playLand('Swamp');
    g.passAll();
    g.act(0).accept();
    for (let s = 1; s < seats; s++) {
      expect(g.legalActions(s as 1 | 2 | 3).filter((a) => a.kind === 'castSpell')).toEqual([]);
    }
  });
});

describe('Syrix, Carrier of the Flame', () => {
  const base = SYRIX.faces[0];
  if (base === undefined) throw new Error('no face');
  const PHOENIX = 'SYNTHETIC Test Phoenix';
  const phoenix: CardDefinition = {
    ...SYRIX,
    name: PHOENIX,
    faces: [{ ...base, name: PHOENIX, abilities: [] }],
  };
  const game = (seats: 2 | 3 | 4 = 2) => {
    const b = scenario({ seats })
      .define(SYRIX)
      .define(phoenix)
      .seat(0)
      .battlefield(PHOENIX, 'Mountain', 'Mountain', 'Swamp', 'Swamp', 'Swamp')
      .graveyard(SYRIX.name)
      .hand(BOLT)
      .library(...FILLER);
    return others(b, seats).at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('another Phoenix dying lets you cast it from the graveyard as the ability resolves', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [PHOENIX], pay: true });
    g.passAll(); // Bolt resolves, the Phoenix dies
    g.passAll(); // the trigger resolves: "you may"
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(SYRIX.name, 'battlefield', { seat: 0 });
  });

  test('declined, it stays in the graveyard', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [PHOENIX], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).decline();
    g.expect.zone(SYRIX.name, 'graveyard', { seat: 0 });
  });

  test('a creature card that left your graveyard lets a Phoenix deal damage at the end step', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [PHOENIX], pay: true });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll(); // Syrix is on the battlefield; a creature card left the graveyard this turn
    g.advanceTo('end');
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets(SYRIX.name, { player: 1 });
    g.passAll();
    g.expect.life(1, 37);
  });

  test.each([3, 4] as const)('with %i seats nobody else may cast it', (seats) => {
    const g = game(seats);
    for (let s = 1; s < seats; s++) {
      expect(g.legalActions(s as 1 | 2 | 3).filter((a) => a.kind === 'castSpell')).toEqual([]);
    }
  });
});

describe('Cryptic Pursuit', () => {
  const faceDown = (g: ScenarioGame) =>
    Object.values(g.state.objects).filter(
      (o) => o?.zone === 'battlefield' && o.faceDown !== undefined,
    );
  const game = (top = 'Divination', seats: 2 | 3 | 4 = 2) => {
    const b = scenario({ seats })
      .define(PURSUIT)
      .seat(0)
      .battlefield(PURSUIT.name, 'Mountain', 'Swamp', 'Swamp', 'Swamp', 'Island')
      .hand(BOLT, 'Murder')
      .library(top, BEARS, ...FILLER);
    return others(b, seats).at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('casting an instant from hand manifests the top card of the library', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll(); // the manifest trigger resolves
    expect(faceDown(g)).toHaveLength(1);
  });

  test('a face-down instant that dies is exiled and may be cast until the end of your next turn', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.passAll();
    const down = faceDown(g)[0];
    if (down === undefined) throw new Error('no manifested card');
    g.act(0).cast('Murder', { targets: [down.id], pay: true });
    g.passAll(); // the face-down creature dies
    g.passAll(); // the trigger resolves
    g.expect.zone('Divination', 'exile', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.legal(0, { cast: 'Divination' });
    g.advanceTo('postcombatMain', { turn: 5 });
    g.expect.legal(0, { cast: 'Divination' });
    g.advanceTo('precombatMain', { turn: 7 });
    g.expect.illegal(0, { cast: 'Divination' });
  });

  test('a face-down creature card that dies stays in the graveyard', () => {
    const g = game(BEARS);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.passAll();
    const down = faceDown(g)[0];
    if (down === undefined) throw new Error('no manifested card');
    g.act(0).cast('Murder', { targets: [down.id], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe("Smuggler's Buggy", () => {
  const hidden = (pick: string) => {
    const g = scenario()
      .define(BUGGY)
      .seat(0)
      .hand(BUGGY.name)
      .battlefield(BEARS, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library('Divination', BEARS, 'Swamp', 'Plains', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BUGGY.name, { pay: true });
    g.passAll();
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'chooseCards'; i += 1) g.passAll();
    g.act(0).chooseCards(pick);
    return g;
  };

  const hit = (g: ScenarioGame) => {
    g.advanceTo('precombatMain', { turn: 5 });
    g.act(0).activate(BUGGY.name);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BUGGY.name);
    for (let i = 0; i < 8 && g.state.pending?.kind !== 'chooseCards'; i += 1) g.passAll();
  };

  test('hideaway exiles one of the top four', () => {
    const g = hidden('Divination');
    g.expect.zone('Divination', 'exile', { seat: 0 });
  });

  test("casting the hidden card for free returns the Vehicle to its owner's hand", () => {
    const g = hidden('Divination');
    hit(g);
    g.act(0).chooseCards('Divination');
    g.passAll();
    g.expect.zone(BUGGY.name, 'hand', { seat: 0 });
  });

  test('declined, the Vehicle stays', () => {
    const g = hidden('Divination');
    hit(g);
    g.act(0).chooseCards();
    g.expect.zone(BUGGY.name, 'battlefield', { seat: 0 });
    g.expect.zone('Divination', 'exile', { seat: 0 });
  });
});
