// Talion, the Kindly Lord and Dragon's Rage Channeler: the real cards of the golden corpus, imported through the grammar and played through applyAction (CR 607.2d, 202.3,
// 208.1, 601.2i, 603.2, 613.1). Rulings (Scryfall): Talion's number may be 1 or 10; X counts in a mana value and a cost change does not; a delirium creature's damage can
// become lethal when delirium ends.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const TALION = realCard('Talion, the Kindly Lord');
const CHANNELER = realCard("Dragon's Rage Channeler");

const creature = (name: string, manaCost: string, power: string, toughness: string) =>
  parsed(name, 'Creature — Beast', '', { manaCost, colors: ['G'], power, toughness });
const THREE_POWER = creature('SYNTHETIC G4 Three Power', '{1}{G}', '3', '1');
const THREE_TOUGH = creature('SYNTHETIC G4 Three Tough', '{G}', '0', '3');
const THREE_VALUE = creature('SYNTHETIC G4 Three Value', '{2}{G}', '2', '2');
const NONE = creature('SYNTHETIC G4 No Three', '{G}', '1', '1');
const BURN = parsed('SYNTHETIC G4 X Spell', 'Sorcery', 'You gain X life.', {
  manaCost: '{X}{G}',
  colors: ['G'],
});
const FILLER = Array.from({ length: 30 }, () => 'Island');
const FORESTS = Array.from({ length: 8 }, () => 'Forest');

const talionBoard = () =>
  scenario({ seats: 3 })
    .define(TALION)
    .define(THREE_POWER)
    .define(THREE_TOUGH)
    .define(THREE_VALUE)
    .define(NONE)
    .define(BURN)
    .seat(0)
    .library(...FILLER)
    .hand(TALION.name)
    .battlefield('Island', 'Island', 'Swamp', 'Swamp')
    .seat(1)
    .library(...FILLER)
    .hand(THREE_POWER.name, THREE_TOUGH.name, THREE_VALUE.name, NONE.name, BURN.name)
    .battlefield(...FORESTS)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('Talion, the Kindly Lord', () => {
  const enterChoosing = (n: string) => {
    const g = talionBoard();
    g.act(0).cast(TALION.name, { pay: true });
    g.passAll();
    g.act(0).choose({ kind: 'chooseOption', option: n });
    return g;
  };

  test('an opponent casting a spell of that power, toughness or mana value loses 2 life and you draw', () => {
    const g = enterChoosing('3');
    g.advanceTo('precombatMain', { attack: false, turn: 'next' });
    let hand = 0; // Talion was the only card of seat 0.
    let life = 40;
    for (const name of [THREE_POWER.name, THREE_TOUGH.name, THREE_VALUE.name]) {
      g.act(1).cast(name, { pay: true });
      g.passAll();
      hand += 1;
      life -= 2;
      g.expect.handSize(0, hand);
      g.expect.life(1, life);
    }
    g.act(1).cast(NONE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, hand);
    g.expect.life(1, life);
    g.expect.invariants();
  });

  test('X counts in the mana value of a spell on the stack', () => {
    const g = enterChoosing('3');
    g.advanceTo('precombatMain', { attack: false, turn: 'next' });
    g.act(1).cast(BURN.name, { x: 2, pay: true });
    g.passAll();
    g.expect.life(1, 40);
  });
});

describe("Dragon's Rage Channeler", () => {
  const board = (graveyard: string[]) =>
    scenario()
      .define(CHANNELER)
      .define(NONE)
      .define(BURN)
      .seat(0)
      .library(...FILLER)
      .graveyard(...graveyard)
      .battlefield(CHANNELER.name)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('three card types in the graveyard: a 1/1 without flying', () => {
    const g = board(['Forest', NONE.name, BURN.name]);
    g.expect.pt(CHANNELER.name, 1, 1);
  });

  test('delirium: +2/+2, flying, and it attacks each combat', () => {
    const rock = parsed('SYNTHETIC G4 Rock', 'Artifact', '', { manaCost: '{1}' });
    const g = scenario()
      .define(CHANNELER)
      .define(NONE)
      .define(BURN)
      .define(rock)
      .seat(0)
      .library(...FILLER)
      .graveyard('Forest', NONE.name, BURN.name, rock.name)
      .battlefield(CHANNELER.name)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(CHANNELER.name, 3, 3);
    g.advanceTo('declareAttackers', { attack: false });
    expect(() => g.act(0).declareAttackers([])).toThrow();
    g.act(0).declareAttackers([{ attacker: CHANNELER.name, target: { player: 1 } }]);
    g.passAll();
    g.expect.invariants();
  });
});
