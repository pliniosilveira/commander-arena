// Bloodchief Ascension (top-1000 group G2), second ability, read from its real Oracle text and run by the engine: "Whenever a card is put into an opponent's graveyard from anywhere, if
// this enchantment has three or more quest counters on it, you may have that player lose 2 life. If you do, you gain 2 life." "That player" is the owner of the card (CR 404.1: a card goes
// to the graveyard of its owner), so with more than one opponent the one who loses life is the one whose graveyard got the card.
// Pins (read from the CR text): CR 603.2 (triggered abilities), CR 603.4 (intervening "if"), CR 404.1 (graveyard), CR 119.3 (life loss), CR 603.5 (optional triggers).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const ASCENSION = real('Bloodchief Ascension');
const MILL = parsed('SYNTHETIC Parsed Mill Three', 'Sorcery', 'Target player mills three cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const FILLER = Array.from({ length: 8 }, () => 'Plains');

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(ASCENSION as CardDefinition)).toEqual([]);
  });

  test('the parsed trigger names the owner of the card as that player', () => {
    const abilities = ASCENSION.faces[0]?.abilities ?? [];
    expect(abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'putIntoGraveyard', who: 'opponent', from: 'anywhere' },
      interveningIf: {
        kind: 'amountIs',
        amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'quest' },
        compare: { cmp: 'atLeast', value: 3 },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: {
              kind: 'loseLife',
              player: { kind: 'ownerOf', of: { kind: 'triggerSubject' } },
              amount: 2,
            },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
          },
        ],
      },
    });
  });
});

describe('the trigger', () => {
  const game = (seats: 2 | 3 | 4, quest: number) => {
    let b = scenario({ seats })
      .define(ASCENSION)
      .define(MILL)
      .seat(0)
      .battlefield(ASCENSION.name, { counters: { quest } })
      .battlefield('Island')
      .hand(MILL.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER);
    if (seats > 2) b = b.seat(2).library(...FILLER);
    if (seats > 3) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([2, 3, 4] as const)(
    'at %i seats, three quest counters: each card an opponent mills drains that opponent for 2 (CR 603.2, 404.1)',
    (seats) => {
      const g = game(seats, 3);
      const victim = seats === 2 ? 1 : 2;
      g.act(0).cast(MILL.name, { targets: [{ player: victim }], pay: true });
      g.passAll();
      // Three cards were milled: three triggers (put on the stack in any order), each a "you may".
      g.act(0).orderTriggers(0, 1, 2);
      for (let i = 0; i < 3; i++) {
        g.passAll();
        g.act(0).accept();
      }
      g.passAll();
      g.expect.life(victim, 40 - 6);
      g.expect.life(0, 40 + 6);
      for (const s of [1, 2, 3] as const) if (s !== victim && s < seats) g.expect.life(s, 40);
      g.expect.invariants();
    },
  );

  test('with two quest counters nothing triggers (intervening "if", CR 603.4)', () => {
    const g = game(2, 2);
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pendingTriggers).toHaveLength(0);
    expect(g.state.stack).toHaveLength(0);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });

  test('declining the "you may" loses and gains nothing', () => {
    const g = game(2, 3);
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).orderTriggers(0, 1, 2);
    for (let i = 0; i < 3; i++) {
      g.passAll();
      g.act(0).decline();
    }
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });

  test('a card put into your own graveyard does not trigger it', () => {
    const g = game(2, 3);
    g.act(0).cast(MILL.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(g.state.pendingTriggers).toHaveLength(0);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });
});

describe('"that player" of a trigger about an opponent’s graveyard (SYNTHETIC variants)', () => {
  test('a milled card names its owner, whichever the effect', () => {
    const [ability] = readAll(
      'Whenever a creature card is put into an opponent’s graveyard from their library, that player loses 1 life.',
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'loseLife', player: { kind: 'ownerOf', of: { kind: 'triggerSubject' } } },
    });
  });

  test('your own graveyard names no opponent: "that player" stays unbound', () => {
    expect(
      dropped(
        'Whenever a card is put into your graveyard from anywhere, that player loses 1 life.',
        'enchantment',
      ),
    ).toBeDefined();
  });
});
