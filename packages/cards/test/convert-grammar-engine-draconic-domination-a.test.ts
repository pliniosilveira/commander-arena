// Draconic Domination deck (issue 215), group A: the REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction.
// Bladewing the Risen: "return target Dragon permanent card from your graveyard" (CR 115.1, 404.1, 205.3m) and "Dragon creatures get +1/+1 until end of turn".
// Boneyard Scourge: "Whenever a Dragon you control dies while this card is in your graveyard" (CR 113.6b, 603.6c, 603.10a, 400.7).
// Wasitora, Nekoru Queen: "that player sacrifices a creature of their choice. If the player can't, you create ..." (CR 608.2c, 701.21a, 101.4).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imported(name: string, oracleText?: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const source = fromGoldenCard(card);
  return importCard(
    oracleText === undefined
      ? source
      : { ...source, faces: source.faces.map((f) => ({ ...f, oracleText })) },
    undefined,
    NO_OVERRIDES,
  );
}

function real(name: string): CardDefinition {
  const result = imported(name);
  expect(result.support.unparsed, name).toEqual([]);
  expect(result.support.status, name).toBe('supported');
  return result.definition;
}

const BLADEWING = real('Bladewing the Risen');
const SCOURGE = real('Boneyard Scourge');
const WASITORA = real('Wasitora, Nekoru Queen');
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4 flying, vigilance
const DAY = 'SYNTHETIC Wrath';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

test.each([BLADEWING, SCOURGE, WASITORA])('$name is a valid card', (card) => {
  expect(validateCard(card)).toEqual([]);
});

describe('Bladewing the Risen', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(BLADEWING)
      .define(SCOURGE)
      .seat(0)
      .library(...LIBRARY)
      .hand(BLADEWING.name)
      .graveyard(SCOURGE.name, { label: 'scourge' })
      .graveyard(BEARS, { label: 'bears' })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Mountain')
      .battlefield('Swamp', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .graveyard(SCOURGE.name, { label: 'theirs' })
      .battlefield(SCOURGE.name, { label: 'other' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('entering, I may return a Dragon permanent card of my graveyard: not a Bear, not another player’s Dragon', () => {
    const g = board();
    g.act(0).cast(BLADEWING.name, { pay: true });
    g.passAll();
    // The one Dragon card of my graveyard is the only legal target, so nothing is asked.
    expect(g.state.pending?.kind).not.toBe('targets');
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    g.expect.zone(SCOURGE.name, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SCOURGE.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('{B}{R} gives every Dragon creature +1/+1 until end of turn, of any player', () => {
    const g = scenario({ seats: 3 })
      .define(BLADEWING)
      .define(SCOURGE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BLADEWING.name, { label: 'bladewing' })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Swamp', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SCOURGE.name, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate('bladewing', { pay: true });
    g.passAll();
    g.expect.pt('bladewing', 5, 5);
    g.expect.pt('theirs', 5, 4);
    g.expect.pt('bears', 2, 2);
    g.expect.invariants();
  });
});

describe('Boneyard Scourge', () => {
  /** Accept the offer and pay {1}{B}. */
  const payForIt = (g: ScenarioGame) => {
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
  };
  /** Seat 0 has a Scourge in the graveyard and `mine` Dragons (other Scourges, not legendary) on the battlefield; seat 1 has a Scourge of its own on the battlefield. */
  const board = (mine = 1) => {
    const b = scenario({ seats: 3 })
      .define(SCOURGE)
      .seat(0)
      .library(...LIBRARY)
      .hand('Murder', DAY)
      .graveyard(SCOURGE.name, { label: 'yard' });
    for (let i = 0; i < mine; i += 1) b.battlefield(SCOURGE.name, { label: `dragon${i}` });
    for (let i = 0; i < 8; i += 1) b.battlefield(i < 4 ? 'Swamp' : 'Plains');
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SCOURGE.name, { label: 'enemy' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const kill = (g: ScenarioGame, what: string) => {
    g.act(0).cast('Murder', { targets: [what], pay: true });
    g.passAll();
  };

  test('"while this card is in your graveyard" alone makes the ability work from there, whatever it does (CR 113.6b)', () => {
    const { definition, support } = imported(
      SCOURGE.name,
      'Whenever a Dragon you control dies while this card is in your graveyard, you gain 1 life.',
    );
    expect(support.status).toBe('supported');
    expect(definition.faces[0]?.abilities).toMatchObject([
      { kind: 'triggered', functionsIn: 'graveyard' },
    ]);
  });

  test('a Dragon I control dies: I may pay {1}{B} and it returns to the battlefield', () => {
    const g = board();
    kill(g, 'dragon0');
    g.expect.pending('confirmOptional', 0);
    payForIt(g);
    g.expect.zone(SCOURGE.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a Dragon another player controls does not trigger it', () => {
    const g = board();
    kill(g, 'enemy');
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.zone(SCOURGE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('dying at the same time as another Dragon I control, it does not trigger (CR 603.10a; Scryfall ruling)', () => {
    const g = scenario({ seats: 3 })
      .define(SCOURGE)
      .seat(0)
      .library(...LIBRARY)
      .hand(DAY)
      .battlefield(SCOURGE.name, { label: 'scourge' })
      .battlefield(SCOURGE.name, { label: 'other' })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DAY, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.zone(SCOURGE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('two Dragons die together: the second trigger finds it gone from the graveyard and returns nothing (CR 400.7)', () => {
    const g = board(2);
    g.act(0).cast(DAY, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    g.passAll();
    payForIt(g);
    if (g.state.pending?.kind === 'confirmOptional') payForIt(g);
    g.expect.zone(SCOURGE.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});

describe('Wasitora, Nekoru Queen', () => {
  const board = (theirs: string[]) => {
    const b = scenario({ seats: 3 })
      .define(WASITORA)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(WASITORA.name, { label: 'wasitora' })
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY);
    theirs.forEach((name, i) => {
      b.battlefield(name, { label: `t${i}` });
    });
    return b
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'third' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const hit = (g: ScenarioGame) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['wasitora'], { player: 1 });
    // To the combat damage and its trigger, with no blocks.
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('the damaged player sacrifices a creature of their choice and I get no token', () => {
    const g = board([BEARS, ANGEL]);
    hit(g);
    // The question of which creature is theirs.
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('t0');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.zone('Cat Dragon', 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('its only creature blocks another attacker and dies in the same damage step: it is gone before the sacrifice, so I get a token (ruling)', () => {
    const g = board([BEARS]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['wasitora', 'mine'], { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 't0', attacker: 'mine' }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.zone('Cat Dragon', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('"If the player cannot" is read only right after a sacrifice another player makes; anywhere else the card stays unsupported', () => {
    for (const text of [
      "Draw a card. If the player can't, draw a card.",
      "Whenever Wasitora attacks, sacrifice a creature. If the player can't, draw a card.",
      "Whenever Wasitora attacks, draw a card. If the player can't, draw a card.",
      "Whenever Wasitora deals combat damage to a player, that player sacrifices a creature of their choice. If you can't, draw a card.",
    ]) {
      expect(imported(WASITORA.name, text).support.status, text).toBe('unsupported');
    }
  });

  test('a player with no creature: I create a 3/3 flying Cat Dragon token', () => {
    const g = board([]);
    hit(g);
    g.expect.zone('Cat Dragon', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.pt('Cat Dragon', 3, 3);
    g.expect.invariants();
  });
});
