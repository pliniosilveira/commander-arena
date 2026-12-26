// Invasion of Ikoria // Zilortha, Apex of Ikoria (top 1,500, group 6), the real card of the golden corpus: the search of library and/or graveyard with the X the Siege was cast with
// (CR 107.3m, 701.23), and the back face's combat damage as though unblocked (CR 510.1c). The other cards are SYNTHETIC. Three seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Invasion of Ikoria // Zilortha, Apex of Ikoria');
if (found === undefined) throw new Error('not in the golden corpus');
const ikoria = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const NAME = ikoria.definition.name;

const creature = (name: string, type: string, cost: string, power: string) =>
  parsed(name, `Creature — ${type}`, '', { manaCost: cost, power, toughness: power });
const beast = creature('SYNTHETIC Beast', 'Beast', '{3}', '6');
const big = creature('SYNTHETIC Big Beast', 'Beast', '{4}', '4');
const human = creature('SYNTHETIC Human', 'Human', '{1}', '1');
const ox = creature('SYNTHETIC Ox', 'Ox', '{2}', '2');

function cast(x: number): ScenarioGame {
  const b = scenario({ seats: 3 });
  for (const def of [ikoria.definition, beast, big, human, ox]) b.define(def);
  b.seat(0)
    .hand(NAME)
    .battlefield('Forest', { count: 5 })
    .library('Forest', big.name, human.name, ox.name)
    .graveyard(beast.name);
  b.seat(1).battlefield(ox.name).library('Forest', 'Forest');
  b.seat(2).library('Forest', 'Forest');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(NAME, { x }).pay();
  g.passAll();
  g.act(0).chooseOption('seat:1');
  g.passAll();
  return g;
}

describe('Invasion of Ikoria', () => {
  test('is supported and valid', () => {
    expect(ikoria.support.unparsed).toEqual([]);
    expect(ikoria.support.status).toBe('supported');
    expect(validateCard(ikoria.definition)).toEqual([]);
  });

  test('finds a non-Human creature card with mana value X or less in either zone', () => {
    const g = cast(3);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`no search, got ${d?.kind}`);
    // The Human and the creature with mana value 4 are not offered.
    expect([...d.legal].sort()).toEqual(
      [g.object({ name: beast.name }).id, g.object({ name: ox.name, zone: 'library' }).id].sort(),
    );
    g.act(0).chooseCards({ name: beast.name, zone: 'graveyard' });
    g.expect.zone(beast.name, 'battlefield');
    g.expect.invariants();
  });

  test('X = 0 finds nothing of a greater mana value', () => {
    const g = cast(0);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(beast.name, 'graveyard');
  });
});

describe('Zilortha, Apex of Ikoria', () => {
  test('a non-Human creature may deal its damage as though unblocked; a Human may not', () => {
    const b = scenario({ seats: 3 });
    for (const def of [ikoria.definition, beast, human, ox]) b.define(def);
    b.seat(0).battlefield(NAME, { face: 1 }).battlefield(beast.name, human.name);
    b.seat(2).battlefield(ox.name, { count: 2 });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([
      { attacker: beast.name, target: { player: 2 } },
      { attacker: human.name, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([
      { blocker: `${ox.name}[0]`, attacker: beast.name },
      { blocker: `${ox.name}[1]`, attacker: human.name },
    ]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error(`expected assignDamage, got ${d?.kind}`);
    expect(d.choices.map((c) => [c.source, c.asUnblocked])).toEqual([
      [g.object({ name: beast.name }).id, { kind: 'player', seat: 2 }],
    ]);
    g.act(0).assignDamage([{ from: beast.name, to: { player: 2 }, amount: 6 }]);
    g.passAll();
    g.expect.life(2, 34);
    g.expect.invariants();
  });
});
