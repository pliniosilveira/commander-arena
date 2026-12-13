// Radiant Performer (Prismari Performance, Commander 2021): the Oracle wording as the owner's brief gave it (it is NOT in the golden corpus yet and its card data is unverified here:
// the name, the cost and the types below are SYNTHETIC placeholders, only the ability text is the wording under test) goes through the grammar as a card with no override, is compared
// with the SYNTHETIC "Echo Performer" of the engine fixtures that `packages/engine/test/scenario-copy-each-other-target.test.ts` plays, and is played through applyAction. Pins CR 603.4 (the
// intervening "if"), CR 115.9c (targets only), CR 707.10 and 707.10e (a copy for each other permanent and player). The CR text is not in this checkout.
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const TEXT =
  'Flash\nWhen this creature enters, if you cast it from your hand, choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players.';

function performer(): CardDefinition {
  const card = fromGoldenCard({
    oracleId: '00000000-0000-4000-8000-000000000001',
    name: 'SYNTHETIC Radiant Performer Text',
    layout: 'normal',
    colorIdentity: ['U', 'R'],
    edhrecRank: null,
    faces: [
      {
        name: 'SYNTHETIC Radiant Performer Text',
        manaCost: '{3}{U}{R}',
        typeLine: 'Creature — Human Wizard',
        oracleText: TEXT,
        power: '3',
        toughness: '3',
        loyalty: null,
        defense: null,
        colors: ['U', 'R'],
      },
    ],
    source: 'SYNTHETIC test card',
  } as Parameters<typeof fromGoldenCard>[0]);
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

const REAL = performer();
const abilitiesOf = (card: CardDefinition) => card.faces[0]?.abilities;

describe('the real wording is the nodes the engine fixture holds', () => {
  test('it is valid and supported', () => {
    expect(validateCard(REAL)).toEqual([]);
  });

  test('the abilities are those of the SYNTHETIC Echo Performer', () => {
    expect(abilitiesOf(REAL)).toEqual(abilitiesOf(syntheticCard('SYNTHETIC Echo Performer')));
  });
});

describe('the card lowered from the text, played', () => {
  const stack = (g: ScenarioGame) =>
    g.state.stack.map((id) => {
      const obj = g.state.objects[id];
      return { copy: obj?.copyOf != null, controller: obj?.controller };
    });

  test('cast from the hand in response to a Bolt, it copies the Bolt for each other permanent and player', () => {
    const g = scenario()
      .define(REAL)
      .seat(0)
      .hand('SYNTHETIC Radiant Performer Text')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Mountain', 'Grizzly Bears')
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.pass();
    g.act(0).cast('SYNTHETIC Radiant Performer Text', { pay: true });
    g.pass();
    g.pass();
    if (g.state.pending?.kind === 'targets') {
      g.act(0).chooseTargets({ name: 'Lightning Bolt', zone: 'stack' });
    }
    g.pass();
    g.pass();
    // The original Bolt, then a copy for the Performer, one for each player.
    expect(stack(g).filter((s) => s.copy)).toHaveLength(3);
    expect(
      stack(g)
        .filter((s) => s.copy)
        .every((s) => s.controller === 0),
    ).toBe(true);
    g.expect.invariants();
  });
});
