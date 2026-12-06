// We Are The Borg deck (issue 80): Borg Incursion, "Create two 1/1 colorless Borg artifact creature tokens, then artifact creatures you control gain protection from the color
// of your choice until end of turn." (REAL text of the golden corpus, no override), defined in an engine scenario and played through applyAction on three and four seats. Pins:
// CR 702.16 (protection), CR 608.2d (the color is chosen once, as the spell resolves), CR 611.2c (the creatures that gain it are fixed as the effect resolves, the new tokens
// among them), CR 111.1 (tokens), CR 608.2c (the "then" instruction sees the tokens the first one made).
// The CR text was not available to this session: the numbers are those the nearby engine code already cites.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Borg Incursion');
if (golden === undefined) throw new Error('Borg Incursion is not in the golden corpus');
const INCURSION = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = INCURSION.definition.name;

const GEAR = parsed('SYNTHETIC Gear', 'Artifact Creature — Construct', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BOLT = 'Lightning Bolt';

const table = (seats: 3 | 4) => {
  const b = scenario({ seats })
    .define(INCURSION.definition)
    .define(GEAR)
    .seat(0)
    .library(...FILLER)
    .hand(NAME)
    .battlefield('Plains', 'Plains', 'Plains')
    .battlefield(GEAR.name, { label: 'gear' })
    .battlefield('Grizzly Bears', { label: 'bears' })
    .seat(1)
    .library(...FILLER)
    .hand(BOLT)
    .battlefield('Mountain')
    .battlefield(GEAR.name, { label: 'theirs' })
    .seat(2)
    .library(...FILLER)
    .hand(BOLT)
    .battlefield('Mountain');
  if (seats === 4) b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, priority: 0 }).build();
};

describe('Borg Incursion reads as supported', () => {
  test('supported, valid, no unread text', () => {
    expect(INCURSION.support.status).toBe('supported');
    expect(INCURSION.support.unparsed).toEqual([]);
    expect(validateCard(INCURSION.definition)).toEqual([]);
  });
});

describe.each([3, 4] as const)('on %i seats', (seats) => {
  const cast = () => {
    const g = table(seats);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    return g;
  };
  const borgs = (g: ReturnType<typeof table>) =>
    g.find({ name: 'Borg', seat: 0, zone: 'battlefield' }).map((o) => o.id);

  test('two 1/1 colorless Borg tokens, then one question about the color, asked of the caster, covering the tokens and the artifact creature', () => {
    const g = cast();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('no question');
    const tokens = borgs(g);
    expect(tokens).toHaveLength(2);
    expect(d.protects).toHaveLength(3);
    expect(d.protects).toEqual(expect.arrayContaining(tokens));
  });

  test('one color for the whole group: the tokens and the artifact creature of the caster have it, nothing else does', () => {
    const g = cast();
    g.act(0).chooseOption('R');
    for (const t of borgs(g)) g.expect.derived(t, { keywords: ['protection'], colors: [] });
    g.expect.derived('gear', { keywords: ['protection'] });
    g.expect.derived('bears', { keywords: [] });
    g.expect.derived('theirs', { keywords: [] });
    g.expect.pending('priority', 0);
  });

  test.each([1, 2] as const)(
    'a red spell of seat %i cannot target a token (protection from red), but can target other creatures',
    (seat) => {
      const g = cast();
      g.act(0).chooseOption('R');
      const token = borgs(g)[0];
      if (token === undefined) throw new Error('no token');
      g.act(0).pass();
      if (seat === 2) g.act(1).pass();
      g.act(seat).cast(BOLT);
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      const legal = (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
      expect(legal).not.toContain(token);
      expect(legal).not.toContain(g.id('gear'));
      expect(legal).toContain(g.id('bears'));
      expect(legal).toContain(g.id('theirs'));
    },
  );

  test('it lasts until end of turn', () => {
    const g = cast();
    g.act(0).chooseOption('R');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('gear', { keywords: [] });
    g.expect.invariants();
  });
});
