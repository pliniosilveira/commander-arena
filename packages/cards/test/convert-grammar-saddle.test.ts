// Saddle (CR 702.171) and "Whenever this creature attacks while saddled" (Brightfield Mustang, Gilded Ghoda, Drover Grizzly, Seraphic Steed, Guardian Sunmare), SYNTHETIC Mounts with the
// real wordings. Pins: CR 702.171a (Saddle N: tap other untapped creatures with total power N or more, becomes saddled until end of turn, only as a sorcery), CR 702.171b (saddled is a
// designation that lasts until end of turn), CR 603.2 ("while saddled" is read as the creature attacks), CR 514.2.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const MUSTANG = parsed(
  'SYNTHETIC Parsed Mustang',
  'Creature — Horse Mount',
  'Whenever this creature attacks while saddled, untap it and put a +1/+1 counter on it.\nSaddle 1',
  { manaCost: '{1}{W}', colors: ['W'], power: '2', toughness: '2' },
);
const GHODA = parsed(
  'SYNTHETIC Parsed Ghoda',
  'Creature — Horse Mount',
  'Whenever this creature attacks while saddled, create a Treasure token.\nSaddle 1',
  { manaCost: '{2}{R}', colors: ['R'], power: '3', toughness: '3' },
);
const BIG = parsed('SYNTHETIC Parsed Big Mount', 'Creature — Ox Mount', 'Saddle 3', {
  manaCost: '{4}{G}',
  colors: ['G'],
  power: '5',
  toughness: '5',
});
const FILLER = Array.from({ length: 6 }, () => 'Plains');

describe('the cards are valid, with the keyword and the trigger the engine runs', () => {
  test.each([MUSTANG, GHODA, BIG])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });

  test('Saddle 3 is the keyword with its power', () => {
    const abilities = (BIG as CardDefinition).faces[0]?.abilities;
    expect(abilities).toEqual([{ kind: 'keyword', keyword: { kind: 'saddle', power: 3 } }]);
  });

  test('"attacks while saddled" is the attack trigger with a trigger condition (not an intervening if)', () => {
    const [trigger] = (GHODA as CardDefinition).faces[0]?.abilities ?? [];
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      triggerCondition: { kind: 'thisSaddled' },
    });
    expect(trigger).not.toHaveProperty('interveningIf');
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'Saddle X',
    'Saddle 0',
    'Saddle',
    'Whenever another creature you control attacks while saddled, draw a card.',
    'Whenever this creature attacks while not saddled, draw a card.',
    'Whenever this creature blocks while saddled, draw a card.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('the Mount in a game (CR 702.171a, 702.171b)', () => {
  const build = () =>
    scenario()
      .define(MUSTANG)
      .define(GHODA)
      .seat(0)
      .battlefield(MUSTANG.name, { label: 'mount' })
      .battlefield('Grizzly Bears', { label: 'rider' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('saddled by tapping a creature, it attacks and the trigger untaps it and grows it', () => {
    const g = build();
    g.act(0).activate(MUSTANG.name);
    g.expect.tapped('rider');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: MUSTANG.name }]);
    g.passAll();
    g.expect.counters('mount', { '+1/+1': 1 });
    g.expect.tapped('mount', false);
    g.expect.invariants();
  });

  test('not saddled, the same attack does nothing extra', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: MUSTANG.name }]);
    g.passAll();
    g.expect.counters('mount', {});
    g.expect.tapped('mount', true);
    g.expect.invariants();
  });

  test('saddled for one turn only: next turn the attack is not saddled', () => {
    const g = build();
    g.act(0).activate(MUSTANG.name);
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: MUSTANG.name }]);
    g.passAll();
    g.expect.counters('mount', {});
  });
});
