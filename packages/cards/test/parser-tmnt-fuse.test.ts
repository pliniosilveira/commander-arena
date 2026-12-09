// The Teenage Mutant Ninja Turtles deck, Double Jump // Flying Kick: "Fuse" on both halves of a split card (CR 702.102) and "Until end of turn, it has base power and toughness 5/5."
// (CR 611.2a, 613.4b). The real card is read from the golden corpus (its real Oracle text), defined in an engine scenario and played through applyAction, so the nodes the parser writes
// are what the engine runs. The engine's own rules of Fuse are pinned in packages/engine/test/scenario-xx-fuse.test.ts.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read as readFace } from './parser-p5-helpers';

const NAME = 'Double Jump // Flying Kick';
const FUSED = 2;

function doubleJump(): CardDefinition {
  const url = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
  const line = readFileSync(url, 'utf8')
    .split('\n')
    .find((l) => l.includes(`"name":"${NAME}"`));
  if (line === undefined) throw new Error(`${NAME} is not in the golden corpus`);
  const [card] = parseGolden(line);
  if (card === undefined) throw new Error(`${NAME} did not parse`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

describe('the lines', () => {
  test('"Until end of turn, it has base power and toughness 5/5." is a set power and toughness until end of turn', () => {
    const parsed = readFace(
      'Put a flying counter on target creature you control. Until end of turn, it has base power and toughness 5/5.',
      'instant',
    );
    expect(parsed.unparsed).toEqual([]);
  });

  test('"Fuse" is the keyword, never anything else', () => {
    expect(readFace('Fuse', 'instant').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'fuse' } },
    ]);
    for (const line of ['Fuse 2', 'Fused', 'Fuse {1}']) {
      expect(readFace(line, 'instant').abilities, line).not.toContainEqual({
        kind: 'keyword',
        keyword: { kind: 'fuse' },
      });
    }
  });
});

describe(NAME, () => {
  const def = doubleJump();

  test('is valid, with Fuse on both halves and the text of each half', () => {
    expect(validateCard(def)).toEqual([]);
    for (const face of def.faces) {
      expect(face.abilities).toEqual([{ kind: 'keyword', keyword: { kind: 'fuse' } }]);
    }
    expect(def.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'addCounters', counter: 'flying', count: 1 },
        { kind: 'setPt', power: 5, toughness: 5, duration: 'untilEndOfTurn' },
      ],
    });
    expect(def.faces[1]?.spell?.effect).toMatchObject({
      kind: 'dealDamage',
      amount: { kind: 'powerOf', of: { kind: 'target', id: 't1' } },
      from: { kind: 'target', id: 't1' },
      to: { kind: 'target', id: 't2' },
    });
  });

  const game = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .define(def)
      .seat(0)
      .hand(NAME)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .battlefield('Giant Spider', { label: 'spider' });
    if (seats === 3) b = b.seat(2).battlefield('Serra Angel', { label: 'angel' });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('cast as both halves: the Bears become a 5/5 with flying, then deal 5 damage', () => {
    const g = game(2);
    g.act(0).cast(NAME, { face: FUSED, targets: ['mine', 'mine', 'spider'], pay: true });
    expect(g.events.find((e) => e.kind === 'spellCast')).toMatchObject({ fused: true });
    g.passAll();
    const bears = g.object('mine');
    expect(bears.counters.flying).toBe(1);
    const view = g.view(0).battlefield.find((o) => o.id === bears.id);
    expect(view?.power).toBe(5);
    expect(view?.keywords).toContain('flying');
    expect(g.find({ name: 'Giant Spider', zone: 'graveyard' })).toHaveLength(1);
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with two opponents, Flying Kick may target the creature of either', () => {
    const g = game(3);
    g.act(0).cast(NAME, { face: FUSED, targets: ['mine', 'mine', 'angel'], pay: true });
    g.passAll();
    // Serra Angel (4/4) takes 5 damage; the Giant Spider of the other opponent is untouched.
    expect(g.find({ name: 'Serra Angel', zone: 'graveyard' })).toHaveLength(1);
    expect(g.object('spider').damage).toBe(0);
    g.expect.invariants();
  });

  test('either half alone, as before', () => {
    const g = game(2);
    g.act(0).cast(NAME, { face: 1, targets: ['mine', 'spider'], pay: true });
    g.passAll();
    // Flying Kick alone: the Bears deal 2 damage.
    expect(g.object('spider').damage).toBe(2);
  });
});
