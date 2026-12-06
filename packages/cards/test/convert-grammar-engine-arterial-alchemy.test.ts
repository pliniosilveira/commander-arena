// Arterial Alchemy (Vampiric Bloodline deck, group C): "When this enchantment enters, create a Blood token for each opponent you have." and "Blood tokens you control are Equipment in
// addition to their other types and have "Equipped creature gets +2/+0" and equip {2}." The REAL Oracle text (the golden corpus) goes through the grammar with no override, is defined in
// an engine scenario with 3 and 4 seats and is played through applyAction. Pins: CR 102.2 (the opponents still in the game), CR 111.1 and 205.3g (a Blood token is an artifact token with
// the Blood subtype, and only the controller's own are Equipment), CR 613.1d (the Equipment type in layer 4), 613.1f (the abilities in layer 6), 613.4c (+2/+0 in layer 7c), 702.6a
// (equip), 301.5 and 704.5p (when a token stops being an Equipment it becomes unattached) and the rulings: each Arterial Alchemy adds +2/+0.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getLegalActions, validateCard } from '@commander-arena/engine';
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

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const LANDS = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Swamp', 'Swamp'];
const ALCHEMY = 'Arterial Alchemy';
const alchemy = real(ALCHEMY);
const SMASH = parsed('SYNTHETIC Enchantment Smash', 'Sorcery', 'Destroy target enchantment.', {
  manaCost: '{R}',
  colors: ['R'],
});
const BLOODLETTING = parsed('SYNTHETIC Single Blood', 'Sorcery', 'Create a Blood token.', {
  manaCost: '{B}',
  colors: ['B'],
});

function game(seats: 2 | 3 | 4, mine: string[] = [], hand: string[] = [ALCHEMY]) {
  const b = scenario({ seats })
    .define(alchemy)
    .define(SMASH)
    .define(BLOODLETTING)
    .seat(0)
    .library(...LIBRARY)
    .hand(...hand)
    .battlefield(BEARS, ...LANDS, ...mine);
  for (let s = 1; s < seats; s += 1) {
    const seat = b.seat(s as 1 | 2 | 3).library(...LIBRARY);
    if (s === 1) seat.battlefield(BEARS, 'Plains', 'Plains');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

/** The equip ability of a Blood token: the last of the abilities the token can activate (its own sacrifice ability is first). */
const equipIndex = (g: ReturnType<typeof game>, token: string) => {
  const id = g.object(token).id;
  const indexes = getLegalActions(g.state, 0)
    .flatMap((a) => (a.kind === 'activate' && a.object === id ? [a.abilityIndex] : []))
    .sort((x, y) => x - y);
  return indexes[indexes.length - 1] ?? -1;
};

describe('Arterial Alchemy (CR 102.2, 111.1, 613.1d, 613.1f, 613.4c, 702.6a)', () => {
  test('the card is valid and read whole', () => {
    expect(validateCard(alchemy)).toEqual([]);
    expect(alchemy.faces[0]?.abilities.length).toBeGreaterThanOrEqual(4);
  });

  test('with three players a Blood token for each of the two opponents', () => {
    const g = game(3);
    g.act(0).cast(ALCHEMY, { pay: true });
    g.passAll();
    g.expect.zone('Blood', 'battlefield', { seat: 0, count: 2 });
  });

  test('with four players one Blood token for each of the three opponents', () => {
    const g = game(4);
    g.act(0).cast(ALCHEMY, { pay: true });
    g.passAll();
    g.expect.zone('Blood', 'battlefield', { seat: 0, count: 3 });
  });

  test('the Blood tokens are Equipment as well; equip {2} gives the equipped creature +2/+0', () => {
    const g = game(3);
    g.act(0).cast(ALCHEMY, { pay: true });
    g.passAll();
    g.expect.derived('Blood[0]', { subtypes: ['Blood', 'Equipment'], types: ['artifact'] });
    g.act(0).activate('Blood[0]', {
      ability: equipIndex(g, 'Blood[0]'),
      targets: [`${BEARS}[0]`],
      pay: true,
    });
    g.passAll();
    g.expect.attached('Blood[0]', `${BEARS}[0]`);
    g.expect.pt(`${BEARS}[0]`, 4, 2);
    g.expect.invariants();
  });

  test('two Arterial Alchemy: the equipped creature gets +2/+0 from each, and the equip cost is still {2}', () => {
    // One Arterial Alchemy is already in play (its enters trigger is over); the other is cast and makes the two Blood tokens.
    const g = game(3, [ALCHEMY]);
    g.act(0).cast(ALCHEMY, { pay: true });
    g.passAll();
    g.act(0).activate('Blood[0]', {
      ability: equipIndex(g, 'Blood[0]'),
      targets: [`${BEARS}[0]`],
      pay: true,
    });
    g.passAll();
    g.expect.pt(`${BEARS}[0]`, 2 + 2 * 2, 2);
  });

  test('when Arterial Alchemy leaves the battlefield the tokens stop being Equipment and are unattached', () => {
    const g = game(3, [], [ALCHEMY, SMASH.name]);
    g.act(0).cast(ALCHEMY, { pay: true });
    g.passAll();
    g.act(0).activate('Blood[0]', {
      ability: equipIndex(g, 'Blood[0]'),
      targets: [`${BEARS}[0]`],
      pay: true,
    });
    g.passAll();
    g.expect.attached('Blood[0]', `${BEARS}[0]`);
    g.act(0).cast(SMASH.name, { pay: true, targets: [{ name: ALCHEMY, seat: 0 }] });
    g.passAll();
    g.expect.zone(ALCHEMY, 'graveyard', { seat: 0 });
    g.expect.derived('Blood[0]', { subtypes: ['Blood'] });
    g.expect.attached('Blood[0]', null);
    g.expect.pt(`${BEARS}[0]`, 2, 2);
    g.expect.invariants();
  });

  test('a Blood token another player controls is not made Equipment', () => {
    const g = scenario({ seats: 3 })
      .define(alchemy)
      .define(BLOODLETTING)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ALCHEMY)
      .seat(1)
      .library(...LIBRARY)
      .hand(BLOODLETTING.name)
      .battlefield('Swamp', 'Swamp')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BLOODLETTING.name, { pay: true });
    g.passAll();
    g.expect.zone('Blood', 'battlefield', { seat: 1, count: 1 });
    g.expect.derived('Blood', { subtypes: ['Blood'] });
  });
});
