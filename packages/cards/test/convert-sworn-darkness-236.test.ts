// Abyssal Persecutor, Lashwrithe, Malicious Affliction, Sudden Spoiling, Wake the Dead and Xathrid Demon (issue 236). The REAL Oracle texts (the golden corpus's golden.jsonl) go
// through the grammar with no override and are played through the engine.
import { readFileSync } from 'node:fs';
import type { Ability, CardDefinition } from '@commander-arena/engine';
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

const PERSECUTOR = real('Abyssal Persecutor');
const LASHWRITHE = real('Lashwrithe');
const AFFLICTION = real('Malicious Affliction');
const SPOILING = real('Sudden Spoiling');
const WAKE = real('Wake the Dead');
const DEMON = real('Xathrid Demon');

/** A SYNTHETIC instant of cost {0} with one effect, to make a player win, lose or destroy something. */
function synthetic(name: string, abilities: CardDefinition['faces'][0]): CardDefinition {
  return { ...AFFLICTION, oracleId: name, name, faces: [{ ...abilities, name }] };
}
const instant = (name: string, effect: object, targets: object[] = []): CardDefinition =>
  synthetic(name, {
    ...AFFLICTION.faces[0],
    manaCost: ['0'],
    oracleText: name,
    abilities: [] as Ability[],
    spell: targets.length === 0 ? { effect } : { targets, effect },
  } as unknown as CardDefinition['faces'][0]);

const WIN = instant('SYNTHETIC Win', { kind: 'winGame', player: { kind: 'you' } });
const LOSE = instant('SYNTHETIC Lose', { kind: 'loseGame', player: { kind: 'eachOpponent' } });
const SLAY = instant('SYNTHETIC Slay', { kind: 'destroy', objects: { kind: 'target', id: 't1' } }, [
  { id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } },
]);

const library = Array.from({ length: 8 }, () => 'Island');

describe('Sworn to Darkness, cards of issue 236', () => {
  test('the cards are valid', () => {
    for (const card of [PERSECUTOR, LASHWRITHE, AFFLICTION, SPOILING, WAKE, DEMON]) {
      expect(validateCard(card), card.name).toEqual([]);
    }
  });

  test('Abyssal Persecutor: opponents cannot lose and its controller cannot win', () => {
    const g = scenario({ seats: 3 })
      .define(PERSECUTOR)
      .define(WIN)
      .define(LOSE)
      .define(SLAY)
      .seat(0)
      .battlefield(PERSECUTOR.name)
      .hand(WIN.name, LOSE.name)
      .library(...library)
      .seat(1)
      .life(0)
      .hand(SLAY.name)
      .library()
      .seat(2)
      .library(...library)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WIN.name).pay();
    g.passAll();
    expect(g.state.result).toBeNull();
    g.act(0).cast(LOSE.name).pay();
    g.passAll();
    expect(g.state.seats.map((s) => s.hasLost)).toEqual([false, false, false]);
    g.act(0).pass();
    g.act(1)
      .cast(SLAY.name, { targets: [PERSECUTOR.name] })
      .pay();
    g.passAll();
    g.expect.zone(PERSECUTOR.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[1]?.hasLost).toBe(true);
    expect(g.state.seats[2]?.hasLost).toBe(false);
  });

  test('Abyssal Persecutor: a draw from an empty library it stopped is forgotten when it leaves', () => {
    const g = scenario({ seats: 3 })
      .define(PERSECUTOR)
      .define(SLAY)
      .seat(0)
      .battlefield(PERSECUTOR.name)
      .hand(SLAY.name)
      .library(...library)
      .seat(1)
      .library()
      .seat(2)
      .library(...library)
      .at('end', { active: 0, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 4 });
    g.advanceTo('precombatMain', { turn: 4 });
    expect(g.state.seats[1]?.hasLost).toBe(false);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0)
      .cast(SLAY.name, { targets: [PERSECUTOR.name] })
      .pay();
    g.passAll();
    expect(g.state.seats[1]?.hasLost).toBe(false);
  });

  test('Abyssal Persecutor does not protect its controller', () => {
    const g = scenario({ seats: 3 })
      .define(PERSECUTOR)
      .seat(0)
      .life(0)
      .battlefield(PERSECUTOR.name)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).pass();
    expect(g.state.seats[0]?.hasLost).toBe(true);
  });

  test('Lashwrithe: the Germ grows with Swamps and Equip pays {B} or 2 life', () => {
    const g = scenario({ seats: 2 })
      .define(LASHWRITHE)
      .seat(0)
      .hand(LASHWRITHE.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .library(...library)
      .seat(1)
      .library(...library)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(LASHWRITHE.name).pay();
    g.passAll();
    g.expect.pt('Phyrexian Germ', 4, 4);
    g.act(0).activate(LASHWRITHE.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.pt('Grizzly Bears', 6, 6);
    // Every land is tapped: each {B/P} is paid with 2 life.
    g.expect.life(0, 36);
  });

  test('Lashwrithe: each {B/P} can be paid with {B}', () => {
    const g = scenario({ seats: 2 })
      .define(LASHWRITHE)
      .seat(0)
      .battlefield(LASHWRITHE.name, 'Swamp', 'Swamp', 'Grizzly Bears')
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(LASHWRITHE.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.pt('Grizzly Bears', 4, 4);
    g.expect.life(0, 40);
  });

  test('wordings that are not these cards stay unread', () => {
    const base = GOLDEN.find((c) => c.name === 'Wake the Dead');
    if (base === undefined) throw new Error('no Wake the Dead');
    const status = (typeLine: string, oracleText: string) => {
      const card = fromGoldenCard(base);
      const [face] = card.faces;
      if (face === undefined) throw new Error('no face');
      const faces = [{ ...face, typeLine, oracleText, power: '2', toughness: '2' }];
      return importCard({ ...card, faces }, undefined, NO_OVERRIDES).support.status;
    };
    expect(
      status(
        'Instant',
        'Draw a card. Sacrifice those creatures at the beginning of the next end step.',
      ),
    ).toBe('unsupported');
    expect(
      status(
        'Instant',
        'Return target artifact card from your graveyard to the battlefield. Sacrifice those creatures at the beginning of the next end step.',
      ),
    ).toBe('unsupported');
    expect(
      status(
        'Creature — Demon',
        "At the beginning of your upkeep, sacrifice an artifact. If you can't sacrifice a creature, you lose 7 life.",
      ),
    ).toBe('unsupported');
    expect(status('Artifact — Equipment', 'Equip {W/U}')).toBe('unsupported');
  });

  test('Malicious Affliction: after a creature died it is copied for a second creature', () => {
    const g = scenario({ seats: 3 })
      .define(AFFLICTION)
      .define(SLAY)
      .seat(0)
      .hand(AFFLICTION.name, SLAY.name)
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .battlefield('Grizzly Bears', 'Giant Spider')
      .seat(2)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(SLAY.name, { targets: ['Grizzly Bears'] })
      .pay();
    g.passAll();
    g.act(0)
      .cast(AFFLICTION.name, { targets: ['Giant Spider'] })
      .pay();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).accept().chooseTargets('Serra Angel');
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 2 });
  });

  test('Malicious Affliction: with no death this turn nothing is copied', () => {
    const g = scenario({ seats: 2 })
      .define(AFFLICTION)
      .seat(0)
      .hand(AFFLICTION.name)
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .battlefield('Giant Spider', 'Serra Angel')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(AFFLICTION.name, { targets: ['Giant Spider'] })
      .pay();
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.zone('Serra Angel', 'battlefield');
  });

  test('Sudden Spoiling: split second, and only the creatures it finds become 0/2 with no abilities', () => {
    const g = scenario({ seats: 3 })
      .define(SPOILING)
      .define(SLAY)
      .seat(0)
      .hand(SPOILING.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .seat(1)
      .battlefield('Serra Angel')
      .battlefield('Giant Spider', { counters: { '+1/+1': 1 } })
      .hand('Grizzly Bears', SLAY.name)
      .seat(2)
      .battlefield('Llanowar Elves')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(SPOILING.name, { targets: [{ player: 1 }] })
      .pay();
    g.act(0).pass();
    expect(g.act(1).try.cast(SLAY.name).ok).toBe(false);
    g.passAll();
    g.expect.pt('Serra Angel', 0, 2);
    g.expect.pt('Giant Spider', 1, 3);
    g.expect.pt({ name: 'Grizzly Bears', seat: 0 }, 2, 2);
    g.expect.pt('Llanowar Elves', 1, 1);
    g.expect.derived('Serra Angel', { keywords: [] });
  });

  test('Wake the Dead: only in an opponent’s combat, X creatures, sacrificed at the next end step', () => {
    const build = () =>
      scenario({ seats: 3 })
        .define(WAKE)
        .seat(0)
        .hand(WAKE.name)
        .graveyard('Grizzly Bears', 'Giant Spider', 'Serra Angel')
        .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
        .library(...library)
        .seat(1)
        .library(...library)
        .seat(2)
        .library(...library)
        .at('precombatMain', { active: 1, turn: 3 })
        .build();
    const early = build();
    early.act(1).pass();
    early.act(2).pass();
    expect(early.act(0).try.cast(WAKE.name).ok).toBe(false);

    const g = build();
    g.advanceTo('beginningOfCombat');
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(WAKE.name).x(2).targets(['Grizzly Bears', 'Giant Spider']).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 0 });
  });

  test('Xathrid Demon: another creature is sacrificed and each opponent loses its power', () => {
    const g = scenario({ seats: 3 })
      .define(DEMON)
      .seat(0)
      .battlefield(DEMON.name, 'Giant Spider')
      .library(...library)
      .seat(1)
      .library(...library)
      .seat(2)
      .library(...library)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 4 });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 0 });
    g.expect.life(0, 40);
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.tapped(DEMON.name, false);
  });

  test('Xathrid Demon: with nothing else to sacrifice it is tapped and costs 7 life', () => {
    const g = scenario({ seats: 3 })
      .define(DEMON)
      .seat(0)
      .battlefield(DEMON.name)
      .library(...library)
      .seat(1)
      .library(...library)
      .seat(2)
      .library(...library)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 4 });
    g.passAll();
    g.expect.zone(DEMON.name, 'battlefield', { seat: 0 });
    g.expect.tapped(DEMON.name, true);
    g.expect.life(0, 33);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });
});
