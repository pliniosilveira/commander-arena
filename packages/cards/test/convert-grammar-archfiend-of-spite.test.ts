// Archfiend of Spite (Merciless Rage Commander 2019 deck, issue 203, group C): "Whenever a source an opponent controls deals damage to ~, that source's controller loses that much life
// unless they sacrifice that many permanents of their choice." The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction in engine scenarios, for 2, 3 and 4 seats. Pins: CR 120.3 and 603.2 (one trigger for each source, for lethal damage too), CR 113.7a (the controller of the
// source), CR 118.12a (all of it or none), CR 118.3 (too few permanents cannot pay), CR 701.21a (the payer chooses), CR 608.2c (that much is the damage dealt).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const ARCHFIEND = real('Archfiend of Spite');
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('the real card, whole', () => {
  test('it is valid', () => {
    expect(validateCard(ARCHFIEND)).toEqual([]);
  });

  test('damage from a source an opponent controls: its controller loses that much life unless they sacrifice that many permanents', () => {
    expect(ARCHFIEND.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'flying' } },
      {
        kind: 'triggered',
        trigger: { kind: 'dealtDamage', what: { kind: 'this' }, sourceController: 'opponent' },
        effect: {
          kind: 'unlessPays',
          player: { kind: 'triggerPlayer' },
          cost: [{ kind: 'sacrifice', what: {}, countAmount: { kind: 'triggerDamage' } }],
          effect: {
            kind: 'loseLife',
            player: { kind: 'triggerPlayer' },
            amount: { kind: 'triggerDamage' },
          },
        },
      },
    ]);
  });
});

describe('the grammar reads only the whole wording', () => {
  const TRIGGER = 'Whenever a source an opponent controls deals damage to ~, ';
  const lowered = (text: string) => readAll(text, 'creature').abilities;

  test('combat damage from such a source, and a creature that loses life only (SYNTHETIC)', () => {
    expect(
      lowered(
        `${TRIGGER.replace('damage', 'combat damage')}that source's controller loses that much life.`,
      ),
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'dealtDamage', combat: true, sourceController: 'opponent' },
        effect: { kind: 'loseLife', player: { kind: 'triggerPlayer' } },
      },
    ]);
  });

  test.each([
    // A source of the controller, a creature, or damage to a player is another event.
    "Whenever a source you control deals damage to ~, that source's controller loses that much life.",
    "Whenever a creature an opponent controls deals damage to ~, that source's controller loses that much life.",
    "Whenever a source an opponent controls deals damage to you, that source's controller loses that much life.",
    // The count and the payer are the damage and the player of the trigger, nothing else.
    `${TRIGGER}that source's controller loses that much life unless they sacrifice that many permanents you control.`,
    `${TRIGGER}that source's controller loses that much life unless you sacrifice that many permanents of their choice.`,
    `${TRIGGER}that source's controller loses 3 life unless they sacrifice that many permanents of their choice.`,
    `${TRIGGER}that source's controller loses that much life unless they sacrifice that many.`,
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').text).toBe(text);
  });

  test('"that many" is the damage of the trigger: a text with no damage in its trigger is unsupported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Card',
        manaCost: '{2}{B}',
        typeLine: 'Creature — Demon',
        power: '2',
        toughness: '2',
        oracleText:
          'When this creature enters, you lose that much life unless you sacrifice that many permanents of their choice.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe.each([2, 3, 4] as const)('Archfiend of Spite with %i seats', (seats) => {
  const build = (permanents = 5) => {
    let b = scenario({ seats })
      .define(ARCHFIEND)
      .seat(0)
      .hand(BOLT)
      .library(...FILLER)
      .battlefield(ARCHFIEND.name, 'Mountain');
    for (let seat = 1; seat < seats; seat += 1) {
      b = b
        .seat(seat as 1 | 2 | 3)
        .hand(BOLT)
        .library(...FILLER)
        .battlefield('Mountain', ...Array.from({ length: permanents - 1 }, () => 'Plains'));
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const bolt = (g: ReturnType<typeof build>, seat: 0 | 1 | 2 | 3) => {
    for (let k = 0; k < seat; k += 1) g.act(k as 0 | 1 | 2 | 3).pass();
    g.act(seat).cast(BOLT, { targets: [ARCHFIEND.name], pay: true });
    g.passAll();
  };
  const last = (seats - 1) as 1 | 2 | 3;

  test('the opponent who dealt the damage may refuse and lose 3 life; nobody else is touched', () => {
    const g = build();
    bolt(g, last);
    g.expect.pending('confirmOptional', last);
    g.act(last).decline();
    g.expect.life(last, 37);
    g.expect.life(0, 40);
    for (let s = 1; s < seats; s += 1) if (s !== last) g.expect.life(s as 1 | 2 | 3, 40);
    g.expect.invariants();
  });

  test('or sacrifice three permanents of their choice and lose nothing', () => {
    const g = build();
    bolt(g, last);
    g.act(last).accept();
    g.act(last).choosePermanents(`Plains[0]`, `Plains[1]`, `Plains[2]`);
    g.expect.life(last, 40);
    g.expect.zone('Plains', 'graveyard', { seat: last });
    g.expect.invariants();
  });

  test('with fewer permanents than the damage they cannot pay and lose the life', () => {
    const g = build(2);
    bolt(g, last);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.life(last, 37);
  });

  test('a source of the controller of the Archfiend does not trigger it', () => {
    const g = build();
    bolt(g, 0);
    g.expect.life(0, 40);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});
