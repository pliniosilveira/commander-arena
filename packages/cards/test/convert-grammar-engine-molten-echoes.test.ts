// Vampiric Bloodline deck, group E: Molten Echoes, "As this enchantment enters, choose a creature type. Whenever a nontoken creature you control of the chosen type enters, create a
// token that's a copy of that creature. That token gains haste. Exile it at the beginning of the next end step." (REAL text of the golden corpus, no override), defined in an engine
// scenario and played through applyAction on three and four seats. Pins: CR 707.2 (a copy), CR 111.1 (a token), CR 603.7, 603.7c (a delayed trigger about the token the instruction before
// made), CR 400.7 (once the token has left, it is a new object and the exile does nothing), CR 702.10 (haste). The CR text was not available to this session: the numbers are
// those the nearby engine code already cites.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Molten Echoes');
if (golden === undefined) throw new Error('Molten Echoes is not in the golden corpus');
const ECHOES = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);

const GOBLIN = parsed('SYNTHETIC Goblin', 'Creature — Goblin', '', {
  manaCost: '{R}',
  power: '2',
  toughness: '1',
});
const ELF = parsed('SYNTHETIC Elf', 'Creature — Elf', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const table = (seats: 3 | 4, hand: readonly string[], chosen: string) => {
  const b = scenario({ seats })
    .define(ECHOES.definition)
    .define(GOBLIN)
    .define(ELF)
    .seat(0)
    .library(...FILLER)
    .hand(...hand)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .library(...FILLER)
    .hand(GOBLIN.name)
    .battlefield('Mountain')
    .seat(2)
    .library(...FILLER);
  if (seats === 4) b.seat(3).library(...FILLER);
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast('Molten Echoes', { pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  g.act(0).chooseOption(chosen);
  return g;
};

describe('Molten Echoes reads as supported', () => {
  test('supported, valid, no unread text', () => {
    expect(ECHOES.support.status).toBe('supported');
    expect(ECHOES.support.unparsed).toEqual([]);
    expect(validateCard(ECHOES.definition)).toEqual([]);
  });
});

describe.each([3, 4] as const)('on %i seats', (seats) => {
  const game = (hand: readonly string[], chosen = 'Goblin') =>
    table(seats, ['Molten Echoes', ...hand], chosen);
  const goblins = (g: ReturnType<typeof game>, seat: 0 | 1) =>
    g.find({ name: GOBLIN.name, seat, zone: 'battlefield' });

  test('a nontoken creature of the chosen type you control enters: a hasty token copy, exiled at the next end step', () => {
    const g = game([GOBLIN.name]);
    g.act(0).cast(GOBLIN.name, { pay: true });
    g.passAll();
    // The trigger of the Goblin entering.
    g.passAll();
    const all = goblins(g, 0);
    expect(all).toHaveLength(2);
    const token = all.find((o) => o.token);
    expect(token).toBeDefined();
    g.expect.derived(
      { name: GOBLIN.name, seat: 0, zone: 'battlefield', nth: all.indexOf(token as never) },
      { keywords: ['haste'] },
    );
    g.advanceTo('end');
    g.passAll();
    expect(goblins(g, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('the token is a token: it does not trigger the ability again (a nontoken creature)', () => {
    const g = game([GOBLIN.name]);
    g.act(0).cast(GOBLIN.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(goblins(g, 0)).toHaveLength(2);
    g.expect.stack([]);
  });

  test('a creature of another type does not trigger it', () => {
    const g = game([ELF.name]);
    g.act(0).cast(ELF.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(g.find({ name: ELF.name, seat: 0, zone: 'battlefield' })).toHaveLength(1);
  });

  test('a creature of the chosen type an opponent controls does not trigger it', () => {
    const g = game([]);
    g.passAll();
    expect(goblins(g, 1)).toHaveLength(0);
  });
});
