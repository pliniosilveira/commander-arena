// "When this creature enters, sacrifice it unless {U} was spent to cast it." (Patagia Viper) and "... unless {G} ..." (Plaxmanta): the rule `condition.unless-mana-color-spent`, lifted
// to the intervening "if" of the enters trigger as "unless it escaped" is (CR 603.4), and the engine's `manaColorSpent` (CR 601.2h, 400.7d, checked with `pnpm rule`). The real cards
// come from the golden corpus, read through the grammar only; the other cards are SYNTHETIC. Ruling of both cards: a permanent that enters without being cast is sacrificed.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};
const PATAGIA = real('Patagia Viper');
const PLAXMANTA = real('Plaxmanta');
const unlessSpent = (color: string) => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  interveningIf: { kind: 'not', term: { kind: 'manaColorSpent', color } },
  effect: { kind: 'sacrifice', objects: { kind: 'this' } },
});

describe('the cards read', () => {
  test.each([
    [PATAGIA, 'U'],
    [PLAXMANTA, 'G'],
  ] as const)(
    '$definition.name: supported, the sacrifice waits on the intervening "if"',
    (card, color) => {
      expect(card.support.unparsed).toEqual([]);
      expect(card.support.status).toBe('supported');
      expect(validateCard(card.definition)).toEqual([]);
      expect(card.definition.faces[0]?.abilities).toContainEqual(unlessSpent(color));
    },
  );

  test('other wordings stay unread', () => {
    // a sacrifice of something else, or the condition in a trigger about another permanent
    dropped('When ~ enters, draw a card unless {U} was spent to cast it.', 'creature');
    dropped(
      'Whenever another creature enters, sacrifice it unless {U} was spent to cast it.',
      'creature',
    );
    expect(
      readAll('When ~ enters, sacrifice it unless {W} was spent to cast it.', 'creature').abilities,
    ).toHaveLength(1);
  });
});

const RAISE = parsed(
  'SYNTHETIC Viper Raise',
  'Sorcery',
  'Return target creature card from your graveyard to the battlefield.',
  { manaCost: '{B}', colors: ['B'] },
);
const LIBRARY = ['Forest', 'Forest', 'Forest', 'Forest'] as const;
const NAME = PATAGIA.definition.name;

function table(
  lands: readonly string[],
  where: 'hand' | 'graveyard' = 'hand',
): ReturnType<ReturnType<typeof scenario>['build']> {
  const b = scenario({ seats: 3 }).define(PATAGIA.definition).define(RAISE);
  const me = b
    .seat(0)
    .battlefield(...lands)
    .library(...LIBRARY);
  if (where === 'hand') me.hand(NAME);
  else me.graveyard(NAME).hand(RAISE.name);
  b.seat(1).library(...LIBRARY);
  b.seat(2).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Patagia Viper in a game of three seats (CR 601.2h, 400.7d, 603.4)', () => {
  test('cast with {U} among the mana spent: it stays, with its two Snakes', () => {
    const g = table(['Forest', 'Island', 'Forest', 'Forest']);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(g.find({ name: 'Snake', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.invariants();
  });

  test('cast without {U}: it is sacrificed, the Snakes stay', () => {
    const g = table(['Forest', 'Forest', 'Forest', 'Forest']);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    // both enters abilities trigger: its controller orders them
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Snake', zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });

  test('put onto the battlefield without being cast: no mana was spent, so it is sacrificed (the ruling)', () => {
    const g = table(['Swamp', 'Island'], 'graveyard');
    const before = g.id(NAME);
    g.act(0).cast(RAISE.name, { targets: [{ name: NAME }], pay: true });
    g.passAll();
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(g.id(NAME)).not.toBe(before);
    expect(g.find({ name: 'Snake', zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });
});
