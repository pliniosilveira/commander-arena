// The damage of "a source you control", doubled, tripled or increased (Solphim, Mayhem Dominus; Twinflame Tyrant; Fiery Emancipation; City on Fire; Tomik, Izzet Sparkmage; Artist's Talent).
// The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as cards with no override and is played through applyAction. Pins: CR 614.1a (a replacement effect),
// CR 120.2b ("noncombat damage" is damage an effect deals), CR 120.3 (the source stays the source), CR 614.5 and 616.1 (each effect applies once; two of them multiply: City on Fire's
// ruling, 3 x 3), CR 701.10g (to double damage is to deal twice that much), CR 102.2 (an opponent).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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

const SOLPHIM = real('Solphim, Mayhem Dominus');
const TYRANT = real('Twinflame Tyrant');
const EMANCIPATION = real('Fiery Emancipation');
const CITY = real('City on Fire');
const TOMIK = real('Tomik, Izzet Sparkmage');
const TALENT = real("Artist's Talent");

const ZAP = parsed('SYNTHETIC DY Zap', 'Instant', '~ deals 2 damage to any target.', {
  manaCost: '{R}',
  colors: ['R'],
});
const BRUTE = parsed('SYNTHETIC DY Brute', 'Creature — Ogre', '', {
  manaCost: '{2}{R}',
  power: '3',
  toughness: '5',
  colors: ['R'],
});
const DEFS = [SOLPHIM, TYRANT, EMANCIPATION, CITY, TOMIK, TALENT, ZAP, BRUTE];
const LIB = Array.from({ length: 10 }, () => 'Mountain');

/** Seat 0 controls `field`, a Brute and Mountains, holds two Zaps; seat 1 has a Brute, Mountains and a Zap. */
function game(field: readonly string[], active: 0 | 1 = 0) {
  let b = scenario({ seats: 2 });
  for (const def of DEFS) b = b.define(def);
  b = b.seat(0).library(...LIB);
  for (const name of field) b = b.battlefield(name);
  b = b
    .battlefield(BRUTE.name)
    .battlefield('Mountain', { count: 4 })
    .hand(ZAP.name, ZAP.name)
    .seat(1)
    .library(...LIB)
    .battlefield(BRUTE.name)
    .battlefield('Mountain', { count: 2 })
    .hand(ZAP.name);
  return b.at('precombatMain', { active, turn: 2 }).build();
}

type Game = ReturnType<typeof game>;
const zap = (g: Game, seat: 0 | 1, target: { player: 0 | 1 } | { name: string; seat: 0 | 1 }) => {
  g.act(seat).cast(`${ZAP.name}[0]`, { targets: [target], pay: true });
  g.passAll();
};
const damageOn = (g: Game, seat: 0 | 1) =>
  g.object({ name: BRUTE.name, zone: 'battlefield', seat }).damage ?? 0;

describe('the cards read as damage replacements of the sources the controller controls', () => {
  test('every card is valid, with the recipients, the multiplier and the noncombat limit its text says', () => {
    for (const def of [SOLPHIM, TYRANT, EMANCIPATION, CITY, TOMIK, TALENT]) {
      expect(validateCard(def), def.name).toEqual([]);
    }
    const replacementOf = (def: CardDefinition) =>
      def.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacementOf(SOLPHIM)).toMatchObject({
      replacement: {
        kind: 'damageDouble',
        sources: { controller: 'you' },
        recipients: 'opponents',
        noncombatOnly: true,
      },
    });
    expect(replacementOf(TYRANT)).toMatchObject({
      replacement: {
        kind: 'damageDouble',
        sources: { controller: 'you' },
        recipients: 'opponents',
      },
    });
    expect(replacementOf(EMANCIPATION)).toMatchObject({
      replacement: { kind: 'damageDouble', sources: { controller: 'you' }, factor: 3 },
    });
    expect(replacementOf(EMANCIPATION)).not.toHaveProperty('replacement.recipients');
    expect(replacementOf(CITY)).toMatchObject({ replacement: { kind: 'damageDouble', factor: 3 } });
    expect(replacementOf(TOMIK)).toMatchObject({
      replacement: { kind: 'damageBonus', amount: 1, noncombatOnly: true },
    });
    expect(replacementOf(TOMIK)).not.toHaveProperty('replacement.opponentPlayersOnly');
  });
});

describe('Solphim, Mayhem Dominus: noncombat damage of your sources to opponents and their permanents is doubled', () => {
  test('a spell deals double damage to an opponent', () => {
    const g = game([SOLPHIM.name]);
    zap(g, 0, { player: 1 });
    g.expect.life(1, 36);
    g.expect.invariants();
  });

  test("a spell deals double damage to an opponent's creature", () => {
    const g = game([SOLPHIM.name]);
    zap(g, 0, { name: BRUTE.name, seat: 1 });
    expect(damageOn(g, 1)).toBe(4);
  });

  test('damage to its controller and their own creature is not doubled', () => {
    const g = game([SOLPHIM.name]);
    zap(g, 0, { player: 0 });
    g.expect.life(0, 38);
    zap(g, 0, { name: BRUTE.name, seat: 0 });
    expect(damageOn(g, 0)).toBe(2);
  });

  test("an opponent's source is not doubled", () => {
    const g = game([SOLPHIM.name], 1);
    zap(g, 1, { player: 0 });
    g.expect.life(0, 38);
  });

  test('combat damage is not doubled (CR 120.2b)', () => {
    const g = game([SOLPHIM.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: BRUTE.name, seat: 0 }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
  });
});

describe('Twinflame Tyrant: all damage of your sources to opponents and their permanents is doubled', () => {
  test('combat damage to an opponent is doubled too', () => {
    const g = game([TYRANT.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: BRUTE.name, seat: 0 }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 34);
  });

  test('damage to its controller is not doubled', () => {
    const g = game([TYRANT.name]);
    zap(g, 0, { player: 0 });
    g.expect.life(0, 38);
  });
});

describe('Fiery Emancipation and City on Fire: the damage of your sources is tripled, whatever the recipient', () => {
  test("a spell deals triple damage to an opponent, and to its controller's own creature", () => {
    const g = game([EMANCIPATION.name]);
    zap(g, 0, { player: 1 });
    g.expect.life(1, 34);
    zap(g, 0, { name: BRUTE.name, seat: 0 });
    g.expect.zone(BRUTE.name, 'graveyard', { seat: 0 });
  });

  test("an opponent's source is not tripled", () => {
    const g = game([CITY.name], 1);
    zap(g, 1, { player: 0 });
    g.expect.life(0, 38);
  });

  test('two of them multiply the damage by nine (ruling of City on Fire)', () => {
    const g = game([EMANCIPATION.name, CITY.name]);
    zap(g, 0, { player: 1 });
    g.expect.life(1, 22);
  });

  test('triple and Twinflame Tyrant to an opponent: six times', () => {
    const g = game([EMANCIPATION.name, TYRANT.name]);
    zap(g, 0, { player: 1 });
    g.expect.life(1, 28);
  });
});

describe('Tomik, Izzet Sparkmage: noncombat damage of your sources to opponents and their permanents plus 1', () => {
  test("a spell deals 1 more to an opponent and to an opponent's creature", () => {
    const g = game([TOMIK.name]);
    zap(g, 0, { player: 1 });
    g.expect.life(1, 37);
    zap(g, 0, { name: BRUTE.name, seat: 1 });
    expect(damageOn(g, 1)).toBe(3);
  });

  test('combat damage is not increased', () => {
    const g = game([TOMIK.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: BRUTE.name, seat: 0 }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
  });
});
