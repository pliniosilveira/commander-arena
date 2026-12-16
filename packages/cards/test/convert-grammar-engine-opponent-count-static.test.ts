// Blazing Sunsteel (Arm for Battle deck, issue 193, group 6): "Equipped creature gets +1/+0 for each opponent you have." The REAL Oracle text (the golden corpus) goes through the
// grammar with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 102.2, 102.3 (the opponents of a player; the ones who left the game are not
// counted, ruling 2020-11-10), CR 613.4c (a static +N/+N in layer 7c, worked out every time the characteristics are), CR 704.5 (a player who loses leaves the game), CR 120.3.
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const SUNSTEEL = 'Blazing Sunsteel';

describe('the lowering', () => {
  const sunsteel = real(SUNSTEEL);

  test('the card is valid and the bonus counts the opponents of the equipment controller', () => {
    expect(validateCard(sunsteel)).toEqual([]);
    expect(sunsteel.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached', types: ['creature'] },
        power: { kind: 'opponentCount' },
        toughness: 0,
      },
    });
  });

  test('a step of +2/+2 is the factor of the count', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Twin Steel',
        typeLine: 'Artifact — Equipment',
        manaCost: '{1}{R}',
        oracleText: 'Equipped creature gets +2/+2 for each opponent you have.\nEquip {4}',
      }),
    );
    expect(imported.support.status).toBe('supported');
    expect(JSON.stringify(imported.definition.faces[0]?.abilities)).toContain(
      '"power":{"kind":"opponentCount","factor":2},"toughness":{"kind":"opponentCount","factor":2}',
    );
  });

  test('"for each opponent" alone, and "for each opponent who ...", are still not read as the count', () => {
    for (const text of [
      'Equipped creature gets +1/+0 for each opponent.',
      'Equipped creature gets +1/+0 for each opponent who lost life this turn.',
    ]) {
      const imported = parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Wrong Steel',
          typeLine: 'Artifact — Equipment',
          manaCost: '{1}{R}',
          oracleText: `${text}\nEquip {4}`,
        }),
      );
      expect(imported.support.status, text).toBe('unsupported');
    }
  });
});

describe('Blazing Sunsteel in play', () => {
  const sunsteel = real(SUNSTEEL);

  const build = (seats: 2 | 3 | 4) => {
    let s = scenario({ seats })
      .define(sunsteel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(SUNSTEEL, { attachedTo: BEARS });
    for (let i = 1; i < seats; i++) s = s.seat(i).library(...LIBRARY);
    return s.at('precombatMain', { active: 0 }).build();
  };

  test('one opponent: +1/+0', () => {
    build(2).expect.pt(BEARS, 3, 2);
  });

  test('three opponents: +3/+0; four seats are +3/+0, three seats +2/+0', () => {
    build(4).expect.pt(BEARS, 5, 2);
    build(3).expect.pt(BEARS, 4, 2);
  });

  test('an opponent who has left the game is not counted (ruling 2020-11-10)', () => {
    const g = build(4);
    g.expect.pt(BEARS, 5, 2);
    // A player concedes on their own priority: pass round until it is theirs.
    const give = (seat: number) => {
      while (g.deciding !== seat) g.pass();
    };
    give(3);
    g.act(3).concede();
    g.expect.hasLost(3, true);
    g.expect.pt(BEARS, 4, 2);
    give(2);
    g.act(2).concede();
    g.expect.hasLost(2, true);
    g.expect.pt(BEARS, 3, 2);
  });

  test('unattached, the equipment gives nothing', () => {
    const g = scenario({ seats: 3 })
      .define(sunsteel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, SUNSTEEL)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 2, 2);
  });
});

describe('the damage ability, at a table of four', () => {
  const sunsteel = real(SUNSTEEL);

  test('the equipped creature deals that much damage, more than its toughness, to any target the controller picks', () => {
    const g = scenario({ seats: 4 })
      .define(sunsteel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(SUNSTEEL, { attachedTo: BEARS })
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: [BEARS], pay: true });
    g.passAll();
    // The Bears took 3 damage (more than their toughness): the ability asks seat 0 for a target and deals 3 to it.
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    expect(g.state.seats[3]?.life).toBe(37);
    expect(g.state.seats[2]?.life).toBe(40);
    g.expect.invariants();
  });
});
