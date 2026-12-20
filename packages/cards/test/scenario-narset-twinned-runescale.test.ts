// Twinned Vision and Runescale Stormbrood // Chilling Screech (Narset deck, issue 1149). The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override
// and is played through applyAction, with 3 seats.
// Pins: CR 702.34a (Flashback: cast from the graveyard for the flashback cost, exiled as it leaves the stack), CR 118.9 (an alternative cost, here mana and a discard), CR 701.9 (Discard),
// CR 107.4e (hybrid mana in the flashback cost), CR 601.2a (the zone a spell was cast from), CR 601.2i and 603.2 (a cast trigger with a choice of two kinds of spell), and the Omen face
// (a creature card in every zone but the stack when cast as an Omen, shuffled into the library as it resolves). The spells cast to trigger the Dragon are SYNTHETIC (built by the grammar).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const VISION = real('Twinned Vision');
const STORMBROOD = real('Runescale Stormbrood // Chilling Screech');
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

describe('Twinned Vision: "Draw a card. If this spell wasn\'t cast from your hand, draw two cards instead. Flashback—{1}{U/R}{U/R}, Discard a card."', () => {
  test('the card is valid; the flashback cost is hybrid mana and a discard', () => {
    expect(validateCard(VISION)).toEqual([]);
    expect(VISION.faces[0]?.abilities).toEqual([
      {
        kind: 'keyword',
        keyword: {
          kind: 'flashback',
          cost: [
            { kind: 'mana', symbols: ['1', 'U/R', 'U/R'] },
            { kind: 'discard', count: 1 },
          ],
        },
      },
    ]);
    expect(VISION.faces[0]?.spell?.effect).toEqual({
      kind: 'conditional',
      condition: { kind: 'not', term: { kind: 'castFromZone', zone: 'hand' } },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      else: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    });
  });

  const start = (zone: 'hand' | 'graveyard', hand: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(VISION)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Island', 'Mountain', 'Island');
    if (zone === 'hand') b.hand(VISION.name, ...hand);
    else b.graveyard(VISION.name).hand(...hand);
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('cast from the hand: one card, and the card goes to the graveyard', () => {
    const g = start('hand', []);
    g.act(0).cast(VISION.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone(VISION.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('flashback: {1}{U/R}{U/R} and a discarded card, two cards drawn, and the card is exiled', () => {
    const g = start('graveyard', ['Forest']);
    g.act(0).cast(VISION.name, { alternative: 'flashback', pay: true });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.stack([VISION.name]);
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.zone(VISION.name, 'exile', { seat: 0 });
    for (const name of ['Island', 'Mountain']) {
      for (const land of g.find({ name, zone: 'battlefield' })) expect(land.tapped).toBe(true);
    }
    g.expect.invariants();
  });

  test('flashback with an empty hand: no card to discard, so it cannot be cast (CR 118.3)', () => {
    const g = start('graveyard', []);
    g.expect.illegal(0, { cast: VISION.name, alternative: 'flashback' });
  });

  test('the grammar reads only the whole wording (SYNTHETIC)', () => {
    for (const text of [
      'Draw a card. If ~ wasn’t cast from your graveyard, draw two cards instead.',
      'Draw a card. If ~ was not cast from your hand, draw two cards instead.',
    ]) {
      const imported = parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Vision',
          manaCost: '{U}',
          typeLine: 'Instant',
          oracleText: text.replaceAll('~', 'SYNTHETIC Vision'),
        }),
      );
      expect(imported.support.status, text).toBe('unsupported');
    }
    expect(dropped('Flashback—{1}{U}, Discard two cards, Discard a card.', 'instant').text).toBe(
      'Flashback—{1}{U}, Discard two cards, Discard a card.',
    );
  });
});

describe('Runescale Stormbrood: "Whenever you cast a noncreature spell or a Dragon spell, this creature gets +2/+0 until end of turn."', () => {
  const SHOCK: CardDefinition = parsed('SYNTHETIC Spark', 'Instant', 'Draw a card.', {
    manaCost: '{R}',
    colors: ['R'],
  });
  const BEAR: CardDefinition = parsed('SYNTHETIC Cub', 'Creature — Bear', '', {
    manaCost: '{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  });
  const WHELP: CardDefinition = parsed('SYNTHETIC Whelp', 'Creature — Dragon', '', {
    manaCost: '{R}',
    colors: ['R'],
    power: '1',
    toughness: '1',
  });

  const start = (spell: CardDefinition, caster: 0 | 1 = 0) =>
    scenario({ seats: 3 })
      .define(STORMBROOD)
      .define(spell)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(STORMBROOD.name, 'Mountain', 'Forest')
      .hand(...(caster === 0 ? [spell.name] : []))
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Forest')
      .hand(...(caster === 1 ? [spell.name] : []))
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: caster })
      .build();

  test('the card is valid, and its Omen face counters a spell with mana value 2 or less', () => {
    expect(validateCard(STORMBROOD)).toEqual([]);
    expect(STORMBROOD.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        by: 'you',
        filter: {
          stackKind: 'spell',
          anyOf: [{ notTypes: ['creature'] }, { subtypes: ['Dragon'] }],
        },
      },
      effect: { kind: 'modifyPt', power: 2, toughness: 0, duration: 'untilEndOfTurn' },
    });
    expect(STORMBROOD.faces[1]?.spell?.effect).toEqual({
      kind: 'counter',
      objects: { kind: 'target', id: 't1' },
    });
  });

  test.each([
    ['a noncreature spell', SHOCK, 4],
    ['a Dragon creature spell', WHELP, 4],
    ['a creature spell that is no Dragon', BEAR, 2],
  ])('%s of mine: power %i', (_label, spell, power) => {
    const g = start(spell);
    g.act(0).cast(spell.name, { pay: true });
    g.passAll();
    g.expect.pt(STORMBROOD.name, power, 4);
  });

  test("an opponent's noncreature spell does not trigger it", () => {
    const g = start(SHOCK, 1);
    g.act(1).cast(SHOCK.name, { pay: true });
    g.passAll();
    g.expect.pt(STORMBROOD.name, 2, 4);
  });

  test('Chilling Screech, cast as the Omen, counters a spell with mana value 2 or less and is shuffled into the library', () => {
    const g = scenario({ seats: 3 })
      .define(STORMBROOD)
      .define(SHOCK)
      .seat(0)
      .library(...LIBRARY)
      .hand(SHOCK.name)
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .hand(STORMBROOD.name)
      .battlefield('Island', 'Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SHOCK.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(STORMBROOD.name, {
      face: 1,
      targets: [{ name: SHOCK.name, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(SHOCK.name, 'graveyard', { seat: 0 });
    g.expect.zone(STORMBROOD.name, 'library', { seat: 1 });
    g.expect.invariants();
  });

  test('the grammar reads only the whole wording (SYNTHETIC)', () => {
    const text =
      'Whenever you cast a noncreature spell or a Dragon spell that targets a creature, ~ gets +2/+0 until end of turn.';
    expect(dropped(text, 'creature', ['Dragon']).text).toBe(text);
  });
});
