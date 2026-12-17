// Brave the Sands: the REAL Oracle text goes through the grammar with no override, is defined in an engine scenario and played through applyAction.
// "Creatures you control have vigilance." / "Each creature you control can block an additional creature each combat."
// Pins: CR 509.1a (a creature blocks one attacker unless an effect lets it block more; each source adds one), CR 509.1b (only the attackers aimed at its controller), CR 510.1d (a
// blocker that blocks several attackers divides its damage as its controller chooses). The creature cards are SYNTHETIC, parsed from text.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const creature = (name: string, power: string, toughness: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', { manaCost: '{1}', power, toughness });
const BRAVE = real('Brave the Sands');
const ATTACKER_ONE = creature('Brave Attacker One', '1', '1');
const ATTACKER_TWO = creature('Brave Attacker Two', '2', '2');
const ATTACKER_THREE = creature('Brave Attacker Three', '3', '3');
const GUARD = creature('Brave Guard', '3', '3');
const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('Brave the Sands: the grammar', () => {
  test('the line is the engine restriction of each creature its controller has', () => {
    const statics = (BRAVE.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'static' ? [a.static] : [],
    );
    expect(statics).toContainEqual({
      kind: 'restriction',
      subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
      restriction: 'canBlockAdditionalCreature',
    });
  });

  test('"two additional creatures" is two of them, each its own ability', () => {
    const card = parsed(
      'SYNTHETIC Brave Banner',
      'Enchantment',
      'Each creature you control can block two additional creatures each combat.',
    );
    const effects = (card.faces[0]?.abilities ?? []).flatMap((x) =>
      x.kind === 'static' && x.static.kind === 'restriction' ? [x.static.restriction] : [],
    );
    expect(effects).toEqual(['canBlockAdditionalCreature', 'canBlockAdditionalCreature']);
  });
});

describe('Brave the Sands: played', () => {
  const game = (seats: 2 | 3) => {
    let b = scenario({ seats });
    for (const c of [BRAVE, ATTACKER_ONE, ATTACKER_TWO, ATTACKER_THREE, GUARD]) b = b.define(c);
    b = b
      .seat(0)
      .battlefield(ATTACKER_ONE.name)
      .battlefield(ATTACKER_TWO.name)
      .battlefield(ATTACKER_THREE.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(GUARD.name)
      .battlefield(BRAVE.name)
      .library(...FILLER);
    if (seats === 3) b = b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: ATTACKER_ONE.name, target: { player: 1 } },
      { attacker: ATTACKER_TWO.name, target: { player: 1 } },
      { attacker: ATTACKER_THREE.name, target: { player: seats === 3 ? 2 : 1 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    return g;
  };

  test('a creature blocks two attackers, the creature ability being the only reason it can', () => {
    const g = game(2);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: GUARD.name, attacker: ATTACKER_ONE.name },
        { blocker: GUARD.name, attacker: ATTACKER_TWO.name },
        { blocker: GUARD.name, attacker: ATTACKER_THREE.name },
      ]).ok,
    ).toBe(false);
    g.act(1).declareBlockers([
      { blocker: GUARD.name, attacker: ATTACKER_ONE.name },
      { blocker: GUARD.name, attacker: ATTACKER_TWO.name },
    ]);
    expect(g.state.combat?.blocks).toHaveLength(2);
  });

  test('with three players, only the attackers aimed at its controller can be blocked', () => {
    const g = game(3);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: GUARD.name, attacker: ATTACKER_ONE.name },
        { blocker: GUARD.name, attacker: ATTACKER_THREE.name },
      ]).ok,
    ).toBe(false);
    g.act(1).declareBlockers([
      { blocker: GUARD.name, attacker: ATTACKER_ONE.name },
      { blocker: GUARD.name, attacker: ATTACKER_TWO.name },
    ]);
    g.passAll();
    // The blocker's controller divides its 3 damage: 1 and 2 kill both attackers.
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error(`expected assignDamage, got ${d?.kind}`);
    expect(d.seat).toBe(1);
    g.act(1).assignDamage([
      { from: GUARD.name, to: ATTACKER_ONE.name, amount: 1 },
      { from: GUARD.name, to: ATTACKER_TWO.name, amount: 2 },
    ]);
    g.expect.zone(ATTACKER_ONE.name, 'graveyard', { seat: 0 });
    g.expect.zone(ATTACKER_TWO.name, 'graveyard', { seat: 0 });
  });
});
