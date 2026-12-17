// Curse of Fool's Wisdom (Merciless Rage Commander 2019 deck, issue 203, group C): "Whenever enchanted player draws a card, they lose 2 life and you gain 2 life." The REAL Oracle text
// (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction in engine scenarios, for 3 and 4 seats. Pins: CR 303.4m (an Aura
// that enchants a player), CR 121.1 and 603.2c (one trigger for each card drawn), CR 603.2 and 113.7a (the trigger resolves though the Curse left), CR 119.3 and 704.5a (the life lost
// and gained as one ability resolves, nobody is out of the game between them). The draw spells are SYNTHETIC (built by the grammar from invented text).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const CURSE = real("Curse of Fool's Wisdom");
const QUICK_DRAW = parsed('SYNTHETIC Quick Draw', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const QUICK_BREAK = parsed('SYNTHETIC Quick Break', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{U}',
  colors: ['U'],
});
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('the real card, whole', () => {
  test('it is valid', () => {
    expect(validateCard(CURSE)).toEqual([]);
  });

  test('a draw trigger of the enchanted player; they lose 2 life, you gain 2', () => {
    expect(CURSE.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'enchant', player: true } },
      {
        kind: 'triggered',
        trigger: { kind: 'drawn', who: 'enchantedPlayer' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'triggerPlayer' }, amount: 2 },
            { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
          ],
        },
      },
    ]);
  });
});

describe('the grammar reads only the whole wording', () => {
  test('the nth card of the enchanted player (SYNTHETIC)', () => {
    expect(
      readAll(
        'Whenever enchanted player draws their second card each turn, you gain 1 life.',
        'enchantment',
        ['Aura', 'Curse'],
      ).abilities,
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'drawn', who: 'enchantedPlayer', nth: 2 },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    ]);
  });

  test.each([
    'Whenever enchanted player draws a card except the first one they draw in each of their draw steps, they lose 1 life.',
    'Whenever enchanted opponent draws a card, they lose 1 life.',
    'Whenever the enchanted player draws a card, they lose 1 life.',
    'Whenever enchanted player draws two cards, they lose 1 life.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment', ['Aura', 'Curse']).text).toBe(text);
  });

  test('a permanent that enchants no player cannot name the enchanted player: unsupported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Plain Enchantment',
        manaCost: '{2}{B}',
        typeLine: 'Enchantment',
        oracleText: 'Whenever enchanted player draws a card, they lose 1 life.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe.each([3, 4] as const)("Curse of Fool's Wisdom with %i seats", (seats) => {
  const build = (life = 20) => {
    let b = scenario({ seats })
      .define(CURSE)
      .define(QUICK_DRAW)
      .define(QUICK_BREAK)
      .seat(0)
      .life(life)
      .hand(CURSE.name, QUICK_DRAW.name, QUICK_BREAK.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island', 'Island')
      .library(...FILLER);
    for (let seat = 1; seat < seats; seat += 1) {
      b = b
        .seat(seat as 1 | 2 | 3)
        .life(life)
        .hand(QUICK_DRAW.name)
        .battlefield('Island', 'Island')
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 0 }).build();
  };
  const enchant = (g: ReturnType<typeof build>, at: 0 | 1 | 2) => {
    g.act(0).cast(CURSE.name, { targets: [{ player: at }], pay: true });
    g.passAll();
  };
  const draw = (g: ReturnType<typeof build>, seat: 0 | 1 | 2 | 3) => {
    for (let k = 0; k < seat; k += 1) g.act(k as 0 | 1 | 2 | 3).pass();
    g.act(seat).cast(QUICK_DRAW.name, { pay: true });
    g.passAll();
  };

  test('the enchanted player draws: they lose 2 life and the controller gains 2; nobody else changes', () => {
    const g = build();
    enchant(g, 1);
    draw(g, 1);
    g.expect.life(1, 18);
    g.expect.life(0, 22);
    g.expect.life(2, 20);
    if (seats === 4) g.expect.life(3, 20);
    g.expect.invariants();
  });

  test('the controller or another opponent drawing does nothing', () => {
    const g = build();
    enchant(g, 1);
    draw(g, 0);
    draw(g, 2);
    g.expect.life(0, 20);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
  });

  test('an Aura on its own controller: lose 2 then gain 2, at 2 life nobody is out between them', () => {
    const g = build(2);
    enchant(g, 0);
    draw(g, 0);
    g.expect.life(0, 2);
    expect(g.state.seats[0]?.hasLost).toBeFalsy();
  });

  test('the trigger resolves though the Curse is destroyed in response (CR 113.7a)', () => {
    const g = build();
    enchant(g, 1);
    g.act(0).pass();
    g.act(1).cast(QUICK_DRAW.name, { pay: true });
    // Every seat passes: the draw spell resolves and the trigger it caused is on the stack.
    for (let k = 0; k < seats; k += 1) g.pass();
    expect(g.state.stack).toHaveLength(1);
    g.expect.zone(QUICK_DRAW.name, 'graveyard', { seat: 1 });
    g.act(0).cast(QUICK_BREAK.name, { targets: [CURSE.name], pay: true });
    g.passAll();
    g.expect.zone(CURSE.name, 'graveyard');
    g.expect.life(1, 18);
    g.expect.life(0, 22);
  });
});
