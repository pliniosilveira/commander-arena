// "Exile ~, then return him to the battlefield transformed under his owner's control" (CR 712.14a, 400.7, 306.5b; rules text unchecked): the REAL text of Nicol Bolas, the Ravager, Jace,
// Vryn's Prodigy and Nissa, Vastwood Seer (the corpus's golden.jsonl, taken from issue 143) goes through the grammar with no override. Those cards are not supported yet (other lines of
// their faces are not read), so this checks the ability itself: it is read, lowered to `exile` and a `moveToZone` of `moved` with `transformed`, and the engine runs it, so the
// permanent comes back as the planeswalker with its printed loyalty.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imported(name: string) {
  const card = GOLDEN.find((c) => c.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
}

const FLIP_BACK = {
  kind: 'sequence',
  effects: expect.arrayContaining([
    { kind: 'exile', objects: { kind: 'this' } },
    {
      kind: 'moveToZone',
      objects: { kind: 'moved' },
      to: 'battlefield',
      transformed: true,
      controller: 'owner',
    },
  ]),
};

describe('the transformed return is read and lowered', () => {
  test.each([
    ['Nicol Bolas, the Ravager', 'transformed under his owner'],
    ["Jace, Vryn's Prodigy", 'transformed under his owner'],
    ['Nissa, Vastwood Seer', 'transformed under her owner'],
  ])('%s: the line is not among the unparsed', (name, text) => {
    const card = imported(name);
    expect(card.support.unparsed.map((u) => u.text).filter((t) => t.includes(text))).toEqual([]);
  });

  test('Nicol Bolas, the Ravager: {4}{U}{B}{R}: exile him, then return him transformed', () => {
    const def = imported('Nicol Bolas, the Ravager').definition;
    const ability = def.faces[0]?.abilities.find(
      (a) => a.kind === 'activated' && a.cost.some((c) => c.kind === 'mana'),
    );
    expect(ability).toMatchObject({ kind: 'activated', effect: FLIP_BACK });
  });

  test('a return that is not transformed keeps the pronouns it had: "him" alone is not read', () => {
    const card = GOLDEN.find((c) => c.name.startsWith('Nicol Bolas, the Ravager'));
    if (card === undefined) throw new Error('missing');
    const edited = {
      ...fromGoldenCard(card),
      faces: fromGoldenCard(card).faces.map((f, i) =>
        i === 0
          ? {
              ...f,
              oracleText: f.oracleText.replace(
                'to the battlefield transformed',
                'to the battlefield',
              ),
            }
          : f,
      ),
    };
    const result = importCard(edited, undefined, NO_OVERRIDES);
    expect(result.support.unparsed.some((u) => u.text.includes('Exile ~, then return him'))).toBe(
      true,
    );
  });
});

describe('the engine runs it', () => {
  const bolas: CardDefinition = imported('Nicol Bolas, the Ravager').definition;

  test('Nicol Bolas, the Ravager comes back as Nicol Bolas, the Arisen with 7 loyalty', () => {
    expect(validateCard(bolas)).toEqual([]);
    const g = scenario()
      .define(bolas)
      .seat(0)
      .battlefield(bolas.name, { label: 'bolas' })
      .battlefield('Island', 'Swamp', 'Mountain', 'Island', 'Swamp', 'Mountain', 'Island')
      .seat(1)
      .build();
    const index = bolas.faces[0]?.abilities.findIndex(
      (a) => a.kind === 'activated' && a.cost.some((c) => c.kind === 'mana'),
    );
    expect(index).toBeGreaterThanOrEqual(0);
    g.act(0).activate('bolas', { ability: index ?? 0, pay: true });
    g.passAll();
    const walker = g.view(0).battlefield.find((o) => o.name === 'Nicol Bolas, the Arisen');
    expect(walker?.types).toContain('planeswalker');
    expect(walker?.counters).toMatchObject({ loyalty: 7 });
  });
});
