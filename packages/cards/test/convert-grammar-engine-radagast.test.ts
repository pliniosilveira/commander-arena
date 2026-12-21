// Radagast of Rhosgobel (spidersssss deck, issue 1201): "The first creature spell you cast each turn costs {2} less to cast and can be cast as though it had flash." The REAL card of
// the golden corpus goes through the grammar with no override; the other cards are SYNTHETIC. The reduction and the permission name the same spell: the first creature spell its
// controller casts this turn, read from the turn log as the spell is cast (CR 601.2f, 601.3b (Casting Spells), 702.8a (Flash)), so a creature spell cast earlier this turn, Radagast
// itself included, leaves neither. The first creature spell need not be the first spell. The tests hold at a table of four: the permission is the controller's alone.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const CORPUS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = CORPUS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const RADAGAST = real('Radagast of Rhosgobel');
const cub = parsed('SYNTHETIC Cub', 'Creature — Bear', 'Trample', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const gift = parsed('SYNTHETIC Small Gift', 'Instant', 'You gain 1 life.', {
  manaCost: '{G}',
  colors: ['G'],
});

/** Seat 0 controls Radagast (or holds it), seat 1 holds the same creatures; it is the turn of `active`, with priority to `priority`. */
const table = (o: {
  onBattlefield: boolean;
  forests: number;
  active: number;
  priority: number;
  step?: 'precombatMain' | 'end';
}) => {
  const forests = Array.from({ length: o.forests }, () => 'Forest');
  const b = scenario({ seats: 4 }).define(RADAGAST).define(cub).define(gift).seat(0);
  if (o.onBattlefield) b.battlefield(RADAGAST.name, ...forests).hand('Grizzly Bears', cub.name);
  else b.battlefield(...forests).hand(RADAGAST.name, 'Grizzly Bears', cub.name);
  b.hand(gift.name).library('Forest', 'Forest');
  for (let s = 1; s < 4; s += 1) {
    b.seat(s)
      .hand('Grizzly Bears')
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .library('Forest', 'Forest');
  }
  return b.at(o.step ?? 'precombatMain', { active: o.active, priority: o.priority }).build();
};

describe('Radagast of Rhosgobel', () => {
  test('the line reads as a reduction and a flash permission of the same spells', () => {
    expect(validateCard(RADAGAST)).toEqual([]);
    const spells = { types: ['creature'], controller: 'you', firstOfTypeThisTurn: true };
    expect(RADAGAST.faces[0]?.abilities).toEqual([
      { kind: 'static', static: { kind: 'costReduction', spells, amount: 2 } },
      { kind: 'static', static: { kind: 'castAsThoughFlash', spells } },
    ]);
  });

  test('on the turn of an opponent, the first creature spell is cast for {G} at instant speed', () => {
    const g = table({ onBattlefield: true, forests: 1, active: 2, priority: 0 });
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the second creature spell of the turn has neither the reduction nor the permission', () => {
    // The end step of its controller's own turn: no sorcery timing, and the priority comes back to seat 0 after the Bears resolve.
    const g = table({ onBattlefield: true, forests: 4, active: 0, priority: 0, step: 'end' });
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.illegal(0, { cast: cub.name });
  });

  test('the first creature spell need not be the first spell of the turn', () => {
    const g = table({ onBattlefield: true, forests: 2, active: 0, priority: 0, step: 'end' });
    g.act(0).cast(gift.name, { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('Radagast cast this turn is the first creature spell: no later one is reduced or cast at instant speed', () => {
    // Five Forests: four pay for Radagast, one is left, and the Bears at full cost ({1}{G}) cannot be paid.
    const g = table({ onBattlefield: false, forests: 5, active: 0, priority: 0 });
    g.act(0).cast(RADAGAST.name, { pay: true });
    g.passAll();
    g.expect.zone(RADAGAST.name, 'battlefield');
    g.expect.illegal(0, { cast: 'Grizzly Bears' });
  });

  test('without a creature spell cast this turn, a later turn of an opponent allows it again', () => {
    const g = table({ onBattlefield: true, forests: 1, active: 3, priority: 0, step: 'end' });
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test('another player gets neither: the permission is the controller of Radagast alone', () => {
    const g = table({ onBattlefield: true, forests: 1, active: 2, priority: 1 });
    g.expect.illegal(1, { cast: 'Grizzly Bears' });
  });
});
