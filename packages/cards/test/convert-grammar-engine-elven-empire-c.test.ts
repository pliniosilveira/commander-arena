// The Elven Empire (Kaldheim Commander) deck, group C: the REAL Oracle text of Pact of the Serpent, Skemfar Shadowsage and Skemfar Elderhall (the corpus's golden.jsonl) goes through the
// grammar with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 205.3m (creature types), CR 702.73a (Changeling), CR 608.2c-d (resolving: the
// type is chosen and X counted as the spell resolves), CR 107.3c (X defined by the text), CR 700.2 (modal triggers: the mode is chosen as the ability is put on the stack), CR 115.1
// and 608.2b (an ability whose only chosen target is illegal does not resolve), CR 109.4 (each opponent), CR 102.2 (3 seats).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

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

const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');
const ELVES = 'Llanowar Elves'; // Elf Druid
const BEARS = 'Grizzly Bears'; // Bear
const CHANGELING = 'Valiant Changeling'; // every creature type

describe('Pact of the Serpent', () => {
  const pact = real('Pact of the Serpent');

  const board = () =>
    scenario()
      .define(pact)
      .seat(0)
      .library(...LIBRARY)
      .hand(pact.name)
      .pool('CBB')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, ELVES, BEARS)
      .at('precombatMain', { active: 0 })
      .build();

  test('the creature type is chosen on resolution; the target player draws and loses X, the creatures they control of that type (CR 608.2d, 107.3c)', () => {
    const g = board();
    g.act(0).cast(pact.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', seat: 0 });
    g.act(0).chooseOption('Elf');
    g.expect.life(1, 38);
    expect(g.state.seats[1]?.hand.length).toBe(2);
    g.expect.invariants();
  });

  test('a type the target player has no creature of draws and loses nothing, and the caster own creatures do not count', () => {
    const g = board();
    g.act(0).cast(pact.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('Goblin');
    g.expect.life(1, 40);
    expect(g.state.seats[1]?.hand.length).toBe(0);
  });

  test('"they" is the target player, a third seat included: only their creatures are counted (CR 109.4, 102.2)', () => {
    const g = scenario({ seats: 3 })
      .define(pact)
      .seat(0)
      .library(...LIBRARY)
      .hand(pact.name)
      .battlefield(ELVES, ELVES, ELVES)
      .pool('CBB')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, ELVES)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(pact.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.expect.life(2, 38);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    expect(g.state.seats[2]?.hand.length).toBe(2);
  });

  test('the grammar reads "they control of the chosen type" only after a choice and a player', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Pact Blind',
        manaCost: '{1}{B}{B}',
        typeLine: 'Sorcery',
        oracleText:
          'Target player draws X cards, where X is the number of creatures they control of the chosen type.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Skemfar Shadowsage', () => {
  const sage = real('Skemfar Shadowsage');

  const board = (seats: 2 | 3, mine: readonly string[]) => {
    const b = scenario({ seats })
      .define(sage)
      .define(real(CHANGELING))
      .seat(0)
      .library(...LIBRARY)
      .hand(sage.name)
      .battlefield(...mine)
      .pool('CCCB');
    const b1 = b.seat(1).library(...LIBRARY);
    const last = seats === 3 ? b1.seat(2).library(...LIBRARY) : b1;
    return last.at('precombatMain', { active: 0 }).build();
  };

  test('each opponent loses X, the most creatures you control sharing a type, the Shadowsage itself counted (CR 205.3m)', () => {
    // Shadowsage (Elf Cleric), two Elves, one Bear: three Elves.
    const g = board(3, [ELVES, ELVES, BEARS]);
    g.act(0).cast(sage.name, { pay: true });
    g.passAll();
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('the other mode: you gain X', () => {
    const g = board(2, [ELVES, BEARS]);
    g.act(0).cast(sage.name, { pay: true });
    g.passAll();
    g.act(0).chooseModes(1);
    g.passAll();
    // Shadowsage and Llanowar Elves are Elves: 2.
    g.expect.life(0, 42);
    g.expect.life(1, 40);
  });

  test('a creature with every creature type shares a type with each group (CR 702.73a)', () => {
    // Shadowsage, Llanowar Elves, Grizzly Bears, Valiant Changeling: Elf group 3 (with the Changeling), Bear group 2.
    const g = board(2, [ELVES, BEARS, CHANGELING]);
    g.act(0).cast(sage.name, { pay: true });
    g.passAll();
    g.act(0).chooseModes(1);
    g.passAll();
    g.expect.life(0, 43);
  });

  test('creatures an opponent controls are not counted', () => {
    const g = board(2, []);
    g.act(0).cast(sage.name, { pay: true });
    g.passAll();
    g.act(0).chooseModes(1);
    g.passAll();
    g.expect.life(0, 41);
  });
});

describe('Skemfar Elderhall', () => {
  const hall = real('Skemfar Elderhall');
  const ARROW = 'Serra Angel'; // 4/4, which -2/-2 does not kill

  const board = (theirs: readonly string[]) =>
    scenario()
      .define(hall)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(hall.name)
      .pool('CCBBG')
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield(...theirs, 'Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();

  test('the target gets -2/-2 and two 1/1 Elf Warrior tokens are created, sacrificing the land as a cost (CR 701.21a)', () => {
    const g = board([BEARS]);
    g.act(0).activate(hall.name, { ability: 2, targets: [BEARS], pay: true });
    g.expect.zone(hall.name, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
    g.expect.zone('Elf Warrior', 'battlefield', { seat: 0, count: 2 });
  });

  test('"up to one": with no target chosen the tokens are still created', () => {
    const g = board([ARROW]);
    g.act(0).activate(hall.name, { ability: 2, targets: [], pay: true });
    g.passAll();
    g.expect.pt(ARROW, 4, 4);
    g.expect.zone('Elf Warrior', 'battlefield', { seat: 0, count: 2 });
  });

  test('the target illegal on resolution: the whole ability does not resolve, so no tokens (CR 608.2b)', () => {
    const g = board([ARROW]);
    g.act(0).activate(hall.name, { ability: 2, targets: [ARROW], pay: true });
    g.pass(0);
    g.act(1).cast('Murder', { targets: [ARROW], pay: true });
    g.passAll();
    g.expect.zone(ARROW, 'graveyard', { seat: 1 });
    g.expect.noObject('Elf Warrior');
  });

  test('it can be activated only as a sorcery (CR 602.5d)', () => {
    const g = board([BEARS]);
    g.advanceTo('beginningOfCombat');
    expect(() =>
      g.act(0).activate(hall.name, { ability: 2, targets: [BEARS], pay: true }),
    ).toThrow();
  });
});

describe('the grammar of the three groups', () => {
  test('"up to one target creature gets ..." is read for a pump with a singular verb, not for a plural group', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Up To One Pump',
        manaCost: '{1}{B}',
        typeLine: 'Instant',
        oracleText: 'Up to one target creature gets -1/-1 until end of turn.',
      }),
    );
    expect(imported.support.status).toBe('supported');
    const bad = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Up To Two Pump Singular',
        manaCost: '{1}{B}',
        typeLine: 'Instant',
        oracleText: 'Up to two target creatures gets -1/-1 until end of turn.',
      }),
    );
    expect(bad.support.status).toBe('unsupported');
  });
});
