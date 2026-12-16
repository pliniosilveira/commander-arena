// Ravenous Gigantotherium: the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction at three seats. "Devour 3. When this creature enters, it deals X damage divided as you choose among up to X target creatures, where X is its power. Each of those creatures deals
// damage equal to its power to this creature."
// Pins: CR 601.2d and 603.3d (the division is announced as the triggered ability is put on the stack, each target gets at least 1, "up to X" allows none), CR 702.82a (devour counters
// raise the power the total is read from), CR 608.2h (X is the power as it is when the ability is put on the stack: the later changes do not change the shares), CR 608.2b (a target that is
// no longer legal is dealt nothing and deals nothing), CR 120.3 and 120.8 (each creature is a source of damage of its own, none from a power of 0), CR 704.5g (the creatures dealt lethal
// damage still deal theirs: state-based actions wait for the end of the resolution).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly, spellCard } from './convert-grammar-helpers';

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

const GIGANTOTHERIUM = real('Ravenous Gigantotherium');
const G = GIGANTOTHERIUM.name;
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const WALL = 'Wall of Stone'; // 0/8
const ANGEL = 'Serra Angel'; // 4/4
const FILLER = Array.from({ length: 10 }, () => 'Forest');

/** Seat 0 has the creature in hand and seven lands; seats 1 and 2 have creatures; `mine` are creatures of seat 0 it may devour. */
function table(mine: readonly string[] = []): ScenarioGame {
  return scenario({ seats: 3 })
    .define(GIGANTOTHERIUM)
    .seat(0)
    .library(...FILLER)
    .hand(G, 'Unsummon')
    .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Island')
    .battlefield(...mine)
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS, { label: 'bears' })
    .battlefield(ANGEL, { label: 'angel' })
    .seat(2)
    .library(...FILLER)
    .battlefield(WALL, { label: 'wall' })
    .battlefield(SPIDER, { label: 'spider' })
    .at('precombatMain', { active: 0 })
    .build();
}

/** The targets the enters trigger asks for, as the decision names them. */
function slot(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const [spec] = d.specs;
  if (spec === undefined) throw new Error('no slot');
  return spec;
}

const divide = (g: ScenarioGame, picks: readonly (readonly [string, number])[]) =>
  g.act(0).try.action({
    kind: 'chooseTargets',
    targets: picks.map(([label, share]) => ({
      kind: 'object' as const,
      id: g.id(label),
      specId: 't1',
      share,
    })),
  });

/** Casts the creature and lets it resolve (no creature of seat 0 to devour, so no question), up to the targets of its trigger. */
function entered(mine: readonly string[] = []): ScenarioGame {
  const g = table(mine);
  g.act(0).cast(G, { pay: true });
  g.passAll();
  return g;
}

describe('the card', () => {
  test('is valid: the total of the division is its own power, and what the targets deal back is the second instruction of the same ability', () => {
    expect(validateCard(GIGANTOTHERIUM)).toEqual([]);
    const trigger = GIGANTOTHERIUM.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const text = JSON.stringify(trigger);
    expect(text).toContain('"divide":{"total":{"kind":"powerOf","of":{"kind":"this"}}}');
    expect(text).toContain('"kind":"dealDividedDamage"');
    expect(text).toContain(
      '"kind":"dealDamageFromEach","sources":{"kind":"target","id":"t1"},"to":{"kind":"this"},"amount":"power"',
    );
  });

  test('"up to X" is no bound of its own: it is the total, which cannot give more targets than 1 each', () => {
    const g = entered();
    const spec = slot(g);
    expect(spec.divide).toBe(3);
    expect(spec.min).toBe(0);
    expect(spec.max).toBe(3);
  });
});

describe('the division (CR 601.2d, 603.3d, 702.82a)', () => {
  test('the total is the power, 3, and every creature of every opponent can be chosen', () => {
    const g = entered();
    const legal = slot(g).legal.map((t) => (t.kind === 'object' ? t.id : -1));
    for (const label of ['bears', 'angel', 'wall', 'spider']) expect(legal).toContain(g.id(label));
  });

  test('devour counts: one creature sacrificed gives 3 counters, power 6, a total of 6', () => {
    const g = table([BEARS]);
    g.act(0).cast(G, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(BEARS);
    const spec = slot(g);
    expect(spec.divide).toBe(6);
    expect(spec.max).toBe(6);
  });

  test('each target needs at least 1 and the total is given out exactly', () => {
    const g = entered();
    expect(
      divide(g, [
        ['bears', 2],
        ['spider', 2],
      ]).ok,
    ).toBe(false);
    expect(
      divide(g, [
        ['bears', 3],
        ['spider', 0],
      ]).ok,
    ).toBe(false);
    g.expect.pending('targets', 0);
  });

  test('no target at all may be chosen (CR 115.1: up to): nothing is dealt, nothing comes back', () => {
    const g = entered();
    expect(divide(g, []).ok).toBe(true);
    g.passAll();
    g.expect.damage(G, 0);
    g.expect.stack([]);
  });
});

describe('the damage, both ways, for creatures of two opponents (CR 120.3, 608.2h)', () => {
  test('each target is dealt its share, and each creature that is still there deals damage equal to its own power to the creature', () => {
    const g = entered();
    expect(
      divide(g, [
        ['bears', 2],
        ['wall', 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.damage('wall', 1);
    // The Bears were dealt lethal damage and still dealt theirs (2); the Wall has power 0 and dealt none (CR 120.8).
    g.expect.damage(G, 2);
    g.expect.invariants();
  });

  test('the creatures of both opponents deal their damage back, and the creature dies when it is too much (CR 704.5g)', () => {
    const g = entered();
    expect(
      divide(g, [
        ['bears', 1],
        ['spider', 1],
        ['angel', 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    // 2 + 2 + 4 = 8 damage to a 3/3: it dies after all three dealt theirs.
    g.expect.zone(G, 'graveyard', { seat: 0 });
    g.expect.damage('bears', 1);
    g.expect.damage('spider', 1);
    g.expect.damage('angel', 1);
  });

  test('the shares are locked in as the ability is put on the stack: the creature bounced in response still deals them (CR 608.2h)', () => {
    const g = entered();
    expect(
      divide(g, [
        ['bears', 2],
        ['spider', 1],
      ]).ok,
    ).toBe(true);
    g.act(0).cast('Unsummon', { targets: [G], pay: true });
    g.passAll();
    g.expect.zone(G, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.damage('spider', 1);
  });

  test('a target that is no longer legal is dealt nothing and deals nothing (CR 608.2b)', () => {
    const g = entered();
    expect(
      divide(g, [
        ['bears', 2],
        ['spider', 1],
      ]).ok,
    ).toBe(true);
    g.act(0).cast('Unsummon', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.expect.damage('spider', 1);
    // Only the Spider (power 2) dealt damage to the creature.
    g.expect.damage(G, 2);
  });
});

describe('the wordings, for other cards that read the same way', () => {
  test('"up to X target creatures" with X the total is no bound at all, whatever X is defined as', () => {
    const card = parsed(
      'SYNTHETIC Counting Biter',
      'Creature — Beast',
      'When ~ enters, it deals X damage divided as you choose among up to X target creatures, where X is the number of creatures you control.',
      { power: '2', toughness: '2' },
    );
    const trigger = card.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    const target = trigger?.kind === 'triggered' ? trigger.targets?.[0] : undefined;
    expect(target?.min ?? 0).toBe(0);
    expect(target?.max).toBeUndefined();
    expect(target?.divide?.total).toMatchObject({ kind: 'countOf' });
  });

  test('"up to X target creatures" with a total that is not that X is not read', () => {
    const imported = parseOnly(
      spellCard(
        'SYNTHETIC Odd Biter',
        'SYNTHETIC Odd Biter deals 2 damage divided as you choose among up to X target creatures, where X is the number of creatures you control.',
      ),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"each of those creatures deals damage equal to its power to ~" needs a slot of targets before it', () => {
    const imported = parseOnly(
      spellCard(
        'SYNTHETIC Lonely Biter',
        'Each of those creatures deals damage equal to its power to SYNTHETIC Lonely Biter.',
      ),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
