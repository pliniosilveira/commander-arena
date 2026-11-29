// Duskana, the Rage Mother (golden corpus, NO_OVERRIDES): "When ~ enters, draw a card for each creature you control with base power and toughness 2/2." and
// "Whenever a creature you control with base power and toughness 2/2 attacks, it gets +3/+3 until end of turn."
// Pins: CR 208.4b and Scryfall's ruling of 2024-02-02 (the base power and toughness are what layer 7b leaves, so a +1/+1 counter or a pump does not change them),
// CR 708.2 (a face-down permanent is a 2/2 creature, so its base is 2/2), CR 603.2 (the attack trigger affects "it", the attacker), CR 107.3 (a count read as the trigger resolves).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string) {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}
const imported = real('Duskana, the Rage Mother');
const DUSKANA: CardDefinition = imported.definition;
const ANGEL = real('Exalted Angel').definition; // morph: a face-down 2/2
const BEARS = 'Grizzly Bears'; // 2/2
const SERRA = 'Serra Angel'; // 4/4
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Duskana, the Rage Mother', () => {
  test('is supported and validates', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(DUSKANA)).toEqual([]);
    const text = JSON.stringify(DUSKANA.faces[0]?.abilities);
    expect(text).toContain('"basePowerIs":2');
    expect(text).toContain('"baseToughnessIs":2');
  });

  const enters = () =>
    scenario()
      .define(DUSKANA)
      .define(ANGEL)
      .seat(0)
      .library(...LIBRARY)
      .hand(DUSKANA.name)
      .battlefield('Mountain')
      .battlefield('Forest')
      .battlefield('Plains', { count: 3 })
      .battlefield(BEARS, { label: 'plain' })
      .battlefield(BEARS, { label: 'grown', counters: { '+1/+1': 2 } })
      .battlefield(ANGEL.name, { faceDown: 'morph' })
      .battlefield(SERRA)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('enters: draws for each creature you control with base 2/2: counters do not change it, a face-down creature counts, 4/4 and opposing 2/2s do not', () => {
    const g = enters();
    g.act(0).cast(DUSKANA.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.handSize(0, 3);
  });

  const attacks = () =>
    scenario()
      .define(DUSKANA)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DUSKANA.name)
      .battlefield(BEARS, { label: 'plain' })
      .battlefield(BEARS, { label: 'grown', counters: { '+1/+1': 1 } })
      .battlefield(SERRA)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a 2/2 that attacks gets +3/+3 until end of turn, and a counter does not stop it', () => {
    const g = attacks();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['plain', 'grown']);
    g.act(0).orderTriggers(0, 1); // one trigger for each attacker
    g.passAll();
    g.expect.pt('plain', 5, 5);
    g.expect.pt('grown', 6, 6);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(1, 40 - 5 - 6);
  });

  test('attackers whose base is not 2/2 (Duskana itself, a 4/4) get nothing', () => {
    const g = attacks();
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: DUSKANA.name }, { name: SERRA }]);
    g.passAll();
    g.expect.pt(DUSKANA.name, 5, 5);
    g.expect.pt(SERRA, 4, 4);
  });
});
