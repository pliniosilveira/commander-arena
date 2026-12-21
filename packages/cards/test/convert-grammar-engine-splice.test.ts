// Splice onto Arcane (Desperate Ritual, CR 702.47a), read by the grammar and run by the engine. Both cards are SYNTHETIC: the splice card's text is the real text of Desperate Ritual (the
// name replaced), the Arcane spell it is spliced onto is an invented "Draw a card." Pins: CR 702.47a (revealed as an Arcane spell is cast, its cost an additional cost, the card stays in
// the hand), 702.47c and 612.10 (the spell has the text after its own), 601.2b (the question is asked as the spell is cast).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const RITUAL_TEXT =
  "Add {R}{R}{R}.\nSplice onto Arcane {1}{R} (As you cast an Arcane spell, you may reveal this card from your hand and pay its splice cost. If you do, add this card's effects to that spell.)";
const ritual = parsed('SYNTHETIC Desperate Ritual', 'Instant — Arcane', RITUAL_TEXT, {
  manaCost: '{1}{R}',
  colors: ['R'],
});
const host = parsed('SYNTHETIC Arcane Host', 'Instant — Arcane', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const plain = parsed('SYNTHETIC Plain Host', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});

const build = (spell: string) =>
  scenario()
    .define(ritual)
    .define(host)
    .define(plain)
    .seat(0)
    .life(20)
    .hand(spell, ritual.name)
    .battlefield('Island', 'Mountain', 'Mountain')
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .build();

describe('the card read from its Oracle text (CR 702.47a)', () => {
  test('is a splice card with the mana of its own text', () => {
    expect(ritual.faces[0]?.abilities).toEqual([
      {
        kind: 'keyword',
        keyword: { kind: 'splice', onto: 'Arcane', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] },
      },
    ]);
    expect(ritual.faces[0]?.spell?.effect).toEqual({
      kind: 'addMana',
      mana: { kind: 'fixed', mana: ['R', 'R', 'R'] },
    });
  });

  test('is spliced onto an Arcane spell: it draws, then adds {R}{R}{R}, and the card stays in the hand', () => {
    const g = build(host.name);
    g.act(0).cast(host.name).splice(ritual.name).pay();
    g.pass();
    g.pass();
    expect(g.state.seats[0]?.manaPool.map((m) => m.color).join('')).toBe('RRR');
    expect(g.state.seats[0]?.hand.map((id) => g.state.objects[id]?.zone)).toEqual(['hand', 'hand']);
    expect(g.state.seats[0]?.hand).toHaveLength(2);
  });

  test('is not offered for a spell that is not Arcane', () => {
    const g = build(plain.name);
    g.act(0).cast(plain.name);
    g.expect.pending('payMana', 0);
  });
});
