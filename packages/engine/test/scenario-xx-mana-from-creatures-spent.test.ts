// "Whenever you cast a creature spell, if three or more mana from creatures was spent to cast it, draw a card." (Inga and Esika, issue 1125): the intervening "if"
// `manaSpentAtLeast` with `fromType` creature, read from the mana the spell's cost was paid with (`StackData.manaSpent.fromTypes`). Pins: CR 601.2h (the mana spent to cast a
// spell), CR 106.3 (the source of the mana), CR 603.4 (an intervening "if"). The trigger card and the spells are SYNTHETIC; Llanowar Elves, Forest and Plains are real. The test
// names only the caster, so it holds with more seats.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WATCHER = 'SYNTHETIC Creature Mana Watcher';
const THREE_DROP = 'SYNTHETIC Three Drop'; // {1}{G}{G} 3/3
const ELVES = 'Llanowar Elves';

const watcher: CardDefinition = singleFace({
  name: WATCHER,
  manaCost: ['2', 'G', 'U'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['G', 'U'],
  colorIdentity: ['G', 'U'],
  power: 4,
  toughness: 4,
  oracleText:
    'SYNTHETIC: whenever you cast a creature spell, if three or more mana from creatures was spent to cast it, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        by: 'you',
        filter: { types: ['creature'], stackKind: 'spell' },
      },
      interveningIf: { kind: 'manaSpentAtLeast', count: 3, fromType: 'creature' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});
const threeDrop: CardDefinition = singleFace({
  name: THREE_DROP,
  manaCost: ['1', 'G', 'G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 3,
  oracleText: '',
  abilities: [],
});

const LIB = Array.from({ length: 12 }, () => 'Plains');
const build = (...sources: string[]) =>
  scenario()
    .define(watcher)
    .define(threeDrop)
    .seat(0)
    .hand(THREE_DROP)
    .library(...LIB)
    .battlefield(WATCHER, ...sources)
    .seat(1)
    .library(...LIB)
    .at('precombatMain', { active: 0 })
    .build();

describe('mana from creatures spent to cast it (CR 601.2h, 106.3, 603.4)', () => {
  test('the SYNTHETIC cards pass validateCard', () => {
    expect(validateCard(watcher)).toEqual([]);
    expect(validateCard(threeDrop)).toEqual([]);
  });

  test('a fromType that is no card type is refused', () => {
    const face = watcher.faces[0];
    if (face === undefined) throw new Error('no face');
    const bad = {
      ...watcher,
      faces: [
        {
          ...face,
          abilities: face.abilities.map((a) =>
            a.kind === 'triggered'
              ? { ...a, interveningIf: { kind: 'manaSpentAtLeast', count: 3, fromType: 'Elf' } }
              : a,
          ),
        },
      ],
    };
    expect(validateCard(bad as never)).not.toEqual([]);
  });

  test('three mana from creatures: the trigger draws a card', () => {
    const g = build(ELVES, ELVES, ELVES);
    g.act(0)
      .cast(THREE_DROP)
      .payManual([`${ELVES}[0]`, `${ELVES}[1]`, `${ELVES}[2]`]);
    expect(g.state.stack.length).toBe(2);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone(THREE_DROP, 'battlefield');
  });

  test('two from creatures and one from a land: no trigger', () => {
    const g = build(ELVES, ELVES, 'Forest');
    g.act(0)
      .cast(THREE_DROP)
      .payManual([`${ELVES}[0]`, `${ELVES}[1]`, 'Forest']);
    expect(g.state.stack.length).toBe(1);
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.zone(THREE_DROP, 'battlefield');
  });
});
