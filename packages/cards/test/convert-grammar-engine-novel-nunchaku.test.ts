// Novel Nunchaku (spidersssss deck, issue 1201): "When this Equipment enters, attach it to target creature you control. When you do, equipped creature fights up to one target
// creature an opponent controls." The REAL card of the golden corpus goes through the grammar with no override; the other cards are SYNTHETIC. Pins: CR 603.12 (Handling Triggered
// Abilities: the reflexive ability triggers when the Equipment was attached this way, and its target is chosen as it goes on the stack), CR 701.14a and 701.14b (Fight: nothing is
// fought when no target was chosen), CR 301.5a (Artifacts: "equipped creature" is the creature the Equipment is attached to), CR 702.6a (Equip). At a table of four, a creature of any
// opponent may be fought.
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

const NUNCHAKU = real('Novel Nunchaku');
const brute = parsed('SYNTHETIC Brute', 'Creature — Ogre', 'Vigilance', {
  manaCost: '{2}{R}',
  power: '2',
  toughness: '3',
  colors: ['R'],
});
const wall = parsed('SYNTHETIC Wall', 'Creature — Wall', 'Defender', {
  manaCost: '{2}{W}',
  power: '0',
  toughness: '5',
  colors: ['W'],
});

const shatter = parsed('SYNTHETIC Snap', 'Instant', 'Destroy target artifact.', {
  manaCost: '{G}',
  colors: ['G'],
});

const table = () =>
  scenario({ seats: 4 })
    .define(NUNCHAKU)
    .define(brute)
    .define(wall)
    .define(shatter)
    .seat(0)
    .hand(NUNCHAKU.name, shatter.name)
    .battlefield('Grizzly Bears', 'Forest', 'Forest', 'Forest', 'Forest')
    .library('Forest', 'Forest')
    .seat(1)
    .battlefield(wall.name)
    .library('Forest', 'Forest')
    .seat(2)
    .library('Forest', 'Forest')
    .seat(3)
    .battlefield(brute.name)
    .library('Forest', 'Forest')
    .at('precombatMain', { active: 0 })
    .build();

/** Casts the Nunchaku and lets it resolve: the Bears are the only creature of seat 0, so its trigger takes them as its target, resolves and asks for the reflexive target. */
const castAndAttach = () => {
  const g = table();
  g.act(0).cast(NUNCHAKU.name, { pay: true });
  g.passAll();
  g.expect.attached(NUNCHAKU.name, 'Grizzly Bears');
  return g;
};

describe('Novel Nunchaku', () => {
  test('the card reads fully: an enters trigger with a reflexive fight, the bonus and equip', () => {
    expect(validateCard(NUNCHAKU)).toEqual([]);
    expect(NUNCHAKU.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'attach', object: { kind: 'this' } },
          {
            kind: 'reflexive',
            targets: [{ min: 0, max: 1, what: { filter: { controller: 'opponent' } } }],
            effect: { kind: 'fight', fighters: { kind: 'attached' } },
          },
        ],
      },
    });
  });

  test('when it is attached, the equipped creature fights a creature of any opponent', () => {
    const g = castAndAttach();
    g.expect.pending('targets', 0);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected the reflexive target');
    // The Wall of seat 1 and the Brute of seat 3: every opponent's creature, not the Bears.
    expect(d.specs[0]?.legal.length).toBe(2);
    expect(d.specs[0]?.min).toBe(0);
    g.act(0).chooseTargets(brute.name);
    g.passAll();
    // The Bears are 3/3 with the Equipment: they deal 3 to the 2/3 Brute and take 2.
    g.expect.zone(brute.name, 'graveyard');
    g.expect.damage('Grizzly Bears', 2);
    g.expect.pt('Grizzly Bears', 3, 3);
    g.expect.invariants();
  });

  test('no creature chosen: nothing fights, and the Equipment stays attached', () => {
    const g = castAndAttach();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(brute.name, 'battlefield');
    g.expect.damage('Grizzly Bears', 0);
    g.expect.attached(NUNCHAKU.name, 'Grizzly Bears');
    g.expect.invariants();
  });

  test('not attached, because the Equipment left before its trigger resolved: no reflexive ability, nothing fights', () => {
    const g = table();
    g.act(0).cast(NUNCHAKU.name, { pay: true });
    for (let seat = 0; seat < 4; seat += 1) g.pass(seat);
    g.expect.stack([`${NUNCHAKU.name} (ability)`]);
    g.act(0).cast(shatter.name, { targets: [NUNCHAKU.name], pay: true });
    g.passAll();
    g.expect.zone(NUNCHAKU.name, 'graveyard');
    g.expect.pending('priority', 0);
    g.expect.zone(brute.name, 'battlefield');
    g.expect.damage('Grizzly Bears', 0);
    g.expect.invariants();
  });
});
