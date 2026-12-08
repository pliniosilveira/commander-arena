// Mishra deck, group E1: Scavenged Brawler and Workshop Elders, imported through the grammar (never a fixture), defined in an engine scenario and played through applyAction. Names start with
// "SYNTHETIC"; the wording of the abilities is that of the real cards.
// Scavenged Brawler: "{5}, Exile this card from your graveyard: Choose target creature. Put four +1/+1 counters, a flying counter, a vigilance counter, a trample counter, and a lifelink counter on that
// creature. Activate only as a sorcery." An ability that works from the graveyard may have several sentences when no later one reads the card the cost exiled.
// Workshop Elders: "At the beginning of combat on your turn, you may have target noncreature artifact you control become a 0/0 artifact creature. If you do, put four +1/+1 counters on it."
// Rules pinned: CR 602.2 and 118.1 (the exile is paid as the ability is activated), 113.6b (the ability works from the graveyard), 122.1b (keyword counters), 307.1 (sorcery timing), 205.1b and 613.1d
// (an artifact that becomes an artifact creature keeps its types), 613.4b and 613.4c (base 0/0, counters on top), 611.2a (no duration), 603.5 and 608.2c ("you may ... if you do"), 101.4 (three seats).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const BRAWLER = parsed(
  'SYNTHETIC Parsed Scavenged Brawler',
  'Creature — Human Warrior',
  '{5}, Exile this card from your graveyard: Choose target creature. Put four +1/+1 counters, a flying counter, a vigilance counter, a trample counter, and a lifelink counter on that creature. Activate only as a sorcery.',
  { manaCost: '{2}{R}', colors: ['R'], power: '2', toughness: '2' },
);
const ELDERS = parsed(
  'SYNTHETIC Parsed Workshop Elders',
  'Creature — Dwarf Artificer',
  'At the beginning of combat on your turn, you may have target noncreature artifact you control become a 0/0 artifact creature. If you do, put four +1/+1 counters on it.',
  { manaCost: '{3}{W}', colors: ['W'], power: '2', toughness: '3' },
);
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('Scavenged Brawler: exile it from the graveyard to counter-load a creature', () => {
  const board = (step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain') =>
    scenario({ seats: 3 })
      .define(BRAWLER)
      .seat(0)
      .library(...FILLER)
      .graveyard(BRAWLER.name)
      .battlefield('Plains', { count: 5 })
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield('Forest')
      .seat(2)
      .library(...FILLER)
      .at(step, { active: 0 })
      .build();

  test('the card is exiled as a cost and the target creature gets every counter', () => {
    const g = board();
    g.act(0).activate(
      { name: BRAWLER.name, zone: 'graveyard', seat: 0 },
      { targets: [BEARS], pay: true },
    );
    g.expect.zone(BRAWLER.name, 'exile', { seat: 0 });
    g.passAll();
    g.expect.counters(BEARS, {
      '+1/+1': 4,
      flying: 1,
      vigilance: 1,
      trample: 1,
      lifelink: 1,
    });
    g.expect.pt(BEARS, 6, 6);
    g.expect.derived(BEARS, { keywords: ['flying', 'vigilance', 'trample', 'lifelink'] });
    g.expect.invariants();
  });

  test('it cannot be activated outside a main phase (sorcery timing)', () => {
    const g = board('beginningOfCombat');
    expect(() =>
      g
        .act(0)
        .activate(
          { name: BRAWLER.name, zone: 'graveyard', seat: 0 },
          { targets: [BEARS], pay: true },
        ),
    ).toThrow();
  });
});

describe('the ability from the graveyard may have several sentences, but a later one cannot read the exiled card', () => {
  test('a second sentence about the card itself stays unsupported', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Graveyard Reader',
        typeLine: 'Creature — Human',
        oracleText:
          '{5}, Exile this card from your graveyard: Choose target creature. Put a +1/+1 counter on that creature. Return this card to your hand.',
        manaCost: '{2}',
        power: '1',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Workshop Elders: an artifact becomes a creature for good', () => {
  const board = (artifact: boolean) => {
    const b = scenario({ seats: 3 })
      .define(ELDERS)
      .seat(0)
      .library(...FILLER)
      .battlefield(ELDERS.name);
    return (artifact ? b.battlefield('Sol Ring') : b)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('accepting makes it a 0/0 artifact creature with four +1/+1 counters, and it stays one', () => {
    const g = board(true);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.counters('Sol Ring', { '+1/+1': 4 });
    g.expect.pt('Sol Ring', 4, 4);
    g.expect.derived('Sol Ring', { types: ['artifact', 'creature'] });
    // No duration: it is still a creature in the next turn.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived('Sol Ring', { types: ['artifact', 'creature'] });
    g.expect.pt('Sol Ring', 4, 4);
    g.expect.invariants();
  });

  test('declining leaves the artifact as it was and puts no counters', () => {
    const g = board(true);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.counters('Sol Ring', {});
    g.expect.derived('Sol Ring', { types: ['artifact'] });
  });

  test('without a noncreature artifact the trigger has no target and does nothing', () => {
    const g = board(false);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.counters(ELDERS.name, {});
  });
});
