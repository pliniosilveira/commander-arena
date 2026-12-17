// "Choose a permanent type. Return all cards of the chosen type from your graveyard to your hand." (Creeping Renaissance deck-support group, CR 110.4, 205.2a, 608.2d, 400.7): the controller
// chooses one of the six permanent types as the spell resolves ("Choose a permanent type": `chooseCreatureType` with `permanentType`), and "the chosen type" of the next sentence is that card
// type (`chosenCardType`). The card here is SYNTHETIC (a made-up name and cost) with the real Oracle text, imported through the grammar. Every opponent test runs with three seats.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const RENAISSANCE = parsed(
  'SYNTHETIC Parsed Renaissance',
  'Sorcery',
  'Choose a permanent type. Return all cards of the chosen type from your graveyard to your hand.\nFlashback {5}{G}{G}',
  { manaCost: '{G}', colors: ['G'] },
);
const WALKER = parsed(
  'SYNTHETIC Parsed Walker',
  'Legendary Planeswalker — Test',
  '+1: You gain 1 life.',
  { manaCost: '{2}', loyalty: '3' },
);
const ENCHANTMENT = parsed('SYNTHETIC Parsed Aura Wall', 'Enchantment', 'Flash', {
  manaCost: '{1}',
});
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Island');

function board() {
  return scenario({ seats: 3 })
    .define(RENAISSANCE)
    .define(WALKER)
    .define(ENCHANTMENT)
    .seat(0)
    .hand(RENAISSANCE.name)
    .battlefield('Forest')
    .graveyard(BEARS, 'Llanowar Elves', 'Sol Ring', WALKER.name, ENCHANTMENT.name, 'Mountain')
    .library(...FILLER)
    .seat(1)
    .graveyard('Giant Spider')
    .library(...FILLER)
    .seat(2)
    .graveyard('Giant Spider')
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

function resolveWith(option: string): ScenarioGame {
  const g = board();
  g.act(0).cast(RENAISSANCE.name, { pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  g.act(0).chooseOption(option);
  g.passAll();
  return g;
}

describe('Choose a permanent type (CR 110.4, 608.2d)', () => {
  test('the options are the six permanent types', () => {
    const g = board();
    g.act(0).cast(RENAISSANCE.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.purpose).toBe('resolvingCardType');
    expect([...d.options].sort()).toEqual(
      ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'].sort(),
    );
  });

  test.each([
    ['creature', [BEARS, 'Llanowar Elves']],
    ['artifact', ['Sol Ring']],
    ['land', ['Mountain']],
    ['planeswalker', ['SYNTHETIC Parsed Walker']],
    ['enchantment', ['SYNTHETIC Parsed Aura Wall']],
  ])('%s: only the cards of that type come back to hand', (option, back) => {
    const g = resolveWith(option);
    const all = [BEARS, 'Llanowar Elves', 'Sol Ring', WALKER.name, ENCHANTMENT.name, 'Mountain'];
    for (const name of all) {
      g.expect.zone(name, back.includes(name) ? 'hand' : 'graveyard', { seat: 0 });
    }
    g.expect.invariants();
  });

  test('a type with no card in the graveyard returns nothing; the other graveyards are left alone', () => {
    const g = resolveWith('battle');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('the spell itself goes to the graveyard and the choice is not kept by anything else', () => {
    const g = resolveWith('creature');
    g.expect.zone(RENAISSANCE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a wrong answer is refused', () => {
    const g = board();
    g.act(0).cast(RENAISSANCE.name, { pay: true });
    g.passAll();
    expect(g.act(0).try.action({ kind: 'chooseOption', option: 'instant' }).ok).toBe(false);
    expect(g.act(0).try.action({ kind: 'chooseOption', option: 'Elf' }).ok).toBe(false);
    g.expect.pending('chooseOption', 0);
  });
});
