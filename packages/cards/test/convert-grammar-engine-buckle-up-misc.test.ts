// The Buckle Up deck, group "misc" (issue 176): the real Oracle text of three cards, read through the whole pipeline and played through applyAction. The card names are
// SYNTHETIC (the text is real, the name replaced); the cards in the graveyards and libraries are SYNTHETIC too.
//  - Colossal Plow's trigger: "add {W}{W}{W} and you gain 3 life. Until end of turn, you don't lose this mana as steps and phases end." (CR 106.4, 500.5, 514.2, 608.2c)
//  - Weatherlight's trigger: "look at the top five ... You may reveal a historic card ... Put the rest on the bottom of your library in a random order." (CR 700.6, 701.20a, 401.4)
//  - Dance of the Manse: "Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more,
//    those permanents are 4/4 creatures in addition to their other types." (CR 107.3a, 202.3, 205.1b, 613.4b, 400.7; a card in a graveyard has X 0 in its cost, CR 107.3b)
import { type CardDefinition, FIXTURE_CARDS } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

function defineCard(
  name: string,
  typeLine: string,
  manaCost: string,
  oracleText: string,
  extra: { power?: string; toughness?: string } = {},
): CardDefinition {
  const imported = importCard(
    syntheticCard({ name, typeLine, manaCost, oracleText, ...extra }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.status, `${name}: ${JSON.stringify(imported.support.unparsed)}`).toBe(
    'supported',
  );
  return imported.definition;
}

const PLOW = defineCard(
  'SYNTHETIC Plow',
  'Creature — Construct',
  '{2}',
  "Whenever ~ attacks, add {W}{W}{W} and you gain 3 life. Until end of turn, you don't lose this mana as steps and phases end.",
  { power: '6', toughness: '3' },
);

describe('mana that stays until end of turn, with a life gain (CR 106.4, 500.5, 514.2)', () => {
  const game = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(PLOW)
      .seat(0)
      .battlefield(PLOW.name)
      .library('Island')
      .seat(1)
      .library('Island');
    const g = (seats === 3 ? b.seat(2).library('Island') : b)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: PLOW.name, target: { player: seats === 3 ? 2 : 1 } }]);
    g.passAll();
    return g;
  };

  test.each([2, 3] as const)(
    'with %i players: three white mana and 3 life as it attacks',
    (seats) => {
      const g = game(seats);
      g.expect.pool(0, { W: 3 });
      g.expect.life(0, seats === 2 ? 43 : 43);
      g.expect.life(1, 40);
    },
  );

  test('the mana stays through the steps and phases of the turn and empties as the turn ends', () => {
    const g = game(3);
    g.advanceTo('combatDamage');
    g.expect.pool(0, { W: 3 });
    g.advanceTo('endOfCombat');
    g.expect.pool(0, { W: 3 });
    g.advanceTo('postcombatMain');
    g.expect.pool(0, { W: 3 });
    g.advanceTo('end');
    g.expect.pool(0, { W: 3 });
    g.advanceTo('upkeep');
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });
});

describe('the sentence that keeps the mana is part of the ability (honesty)', () => {
  test('without it the mana empties as the step ends', () => {
    const plain = defineCard(
      'SYNTHETIC Plain Plow',
      'Creature — Construct',
      '{2}',
      'Whenever ~ attacks, add {W}{W}{W} and you gain 3 life.',
      { power: '6', toughness: '3' },
    );
    const g = scenario()
      .define(plain)
      .seat(0)
      .battlefield(plain.name)
      .library('Island')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: plain.name }]);
    g.passAll();
    g.expect.pool(0, { W: 3 });
    g.advanceTo('combatDamage');
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });
});

const WEATHERLIGHT = defineCard(
  'SYNTHETIC Weatherlight',
  'Creature — Construct',
  '{4}',
  'Whenever ~ deals combat damage to a player, look at the top five cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.',
  { power: '4', toughness: '5' },
);
const LEGEND = defineCard('SYNTHETIC Legend', 'Legendary Creature — Human', '{1}{G}', '', {
  power: '2',
  toughness: '2',
});

describe('look at the top five, reveal a historic card (CR 700.6, 701.20a, 401.4)', () => {
  const game = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(WEATHERLIGHT)
      .define(LEGEND)
      .seat(0)
      .battlefield(WEATHERLIGHT.name)
      .library('Island', 'Sol Ring', 'Grizzly Bears', LEGEND.name, 'Island', 'Forest', 'Island')
      .seat(1)
      .library('Island');
    const g = (seats === 3 ? b.seat(2).library('Island') : b)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: WEATHERLIGHT.name, target: { player: seats === 3 ? 2 : 1 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    return g;
  };

  test.each([2, 3] as const)(
    'with %i players: only artifact, legendary and Saga cards may be taken',
    (seats) => {
      const g = game(seats);
      const d = g.state.pending;
      if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
      expect(d.purpose).toBe('lookTake');
      expect(d.looked).toHaveLength(5);
      const historic = [
        g.id({ name: 'Sol Ring', zone: 'library' }),
        g.id({ name: LEGEND.name, zone: 'library' }),
      ];
      expect([...d.legal].sort()).toEqual([...historic].sort());
      const before = g.state.seats[0]?.library ?? [];
      g.act(0).chooseCards('Sol Ring');
      g.expect.zone('Sol Ring', 'hand', { seat: 0 });
      // The four cards left of the five go on the bottom; the two below them are now on top.
      g.expect.librarySize(0, 6);
      const top = g.state.seats[0]?.library.slice(0, 2);
      expect(top).toEqual([before[5], before[6]]);
      // The four cards not taken are the last four, in an order the game picks (they are new objects, CR 400.7): the legendary card stays in the library.
      expect(g.state.seats[0]?.library).toHaveLength(6);
      g.expect.zone(LEGEND.name, 'library', { seat: 0 });
    },
  );

  test('the player may take nothing: all five go to the bottom', () => {
    const g = game(2);
    g.act(0).chooseCards();
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 7);
    expect(FIXTURE_CARDS['Sol Ring']).toBeDefined();
  });
});

const DANCE_TEXT =
  'Return up to X target artifact and/or non-Aura enchantment cards each with mana value X or less from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types.';
const DANCE = defineCard('SYNTHETIC Manse Dance', 'Sorcery', '{X}{W}{U}', DANCE_TEXT);
const RELIC = defineCard('SYNTHETIC Relic', 'Artifact', '{2}', '');
const BIG_RELIC = defineCard('SYNTHETIC Big Relic', 'Artifact', '{5}', '');
const SHRINE = defineCard('SYNTHETIC Shrine', 'Enchantment', '{1}{W}', '');
const BINDING = defineCard('SYNTHETIC Binding', 'Enchantment — Aura', '{1}{W}', 'Enchant creature');
const BOOK = defineCard('SYNTHETIC Book', 'Artifact', '{X}{X}', '');

describe('Dance of the Manse (CR 107.3a, 202.3, 205.1b, 613.4b)', () => {
  const game = (graveyard: readonly string[], lands = 4, seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(DANCE)
      .define(RELIC)
      .define(BIG_RELIC)
      .define(SHRINE)
      .define(BINDING)
      .define(BOOK)
      .seat(0)
      .hand(DANCE.name)
      .graveyard(...graveyard)
      .battlefield('Plains', { count: lands - 1 })
      .battlefield('Island')
      .library('Island')
      .seat(1)
      .library('Island');
    return (seats === 3 ? b.seat(2).library('Island') : b)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test.each([2, 3] as const)(
    'with %i players: X is announced, then up to X targets with mana value X or less',
    (seats) => {
      const g = game(
        [RELIC.name, BIG_RELIC.name, SHRINE.name, BINDING.name, 'Grizzly Bears'],
        4,
        seats,
      );
      g.act(0).cast(DANCE.name);
      g.act(0).chooseX(2);
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      const [spec] = d.specs;
      // Mana value 2 or less, an artifact or an enchantment that is no Aura: the big relic, the Aura and the creature are not offered.
      expect(spec?.min).toBe(0);
      expect(spec?.max).toBe(2);
      const offered = (spec?.legal ?? [])
        .flatMap((t) => (t.kind === 'object' ? [t.id] : []))
        .sort();
      expect(offered).toEqual(
        [
          g.id({ name: RELIC.name, zone: 'graveyard' }),
          g.id({ name: SHRINE.name, zone: 'graveyard' }),
        ].sort(),
      );
      g.act(0).chooseTargets(RELIC.name, SHRINE.name);
      g.act(0).payAuto();
      g.passAll();
      g.expect.zone(RELIC.name, 'battlefield', { seat: 0 });
      g.expect.zone(SHRINE.name, 'battlefield', { seat: 0 });
      g.expect.zone(BIG_RELIC.name, 'graveyard', { seat: 0 });
      // X is less than 6: the permanents are no creatures.
      g.expect.derived(RELIC.name, { types: ['artifact'] });
      g.expect.derived(SHRINE.name, { types: ['enchantment'] });
    },
  );

  test('up to X: fewer targets, or none, are allowed', () => {
    const g = game([RELIC.name, SHRINE.name]);
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(2);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(RELIC.name, 'battlefield', { seat: 0 });
    g.expect.zone(SHRINE.name, 'graveyard', { seat: 0 });
  });

  test('X is not limited by the cards in the graveyard: X 6 with one target, and it enters as a 4/4 creature', () => {
    const g = game([RELIC.name], 8);
    g.act(0).cast(DANCE.name);
    expect(g.legalActions(0).flatMap((a) => (a.kind === 'chooseX' ? [a.value] : []))).toContain(6);
    g.act(0).chooseX(6);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(RELIC.name, 'battlefield', { seat: 0 });
    g.expect.derived(RELIC.name, { types: ['artifact', 'creature'] });
    g.expect.pt(RELIC.name, 4, 4);
  });

  test('the creature is there as the permanent enters: it is an artifact creature, not a noncreature that changes (CR 205.1b)', () => {
    const g = game([RELIC.name, SHRINE.name], 8);
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(6);
    g.act(0).chooseTargets(RELIC.name, SHRINE.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.derived(SHRINE.name, { types: ['enchantment', 'creature'] });
    g.expect.pt(SHRINE.name, 4, 4);
    // For good: the effect has no end.
    g.advanceTo('upkeep');
    g.expect.pt(SHRINE.name, 4, 4);
  });

  test('it enters as a creature: a creature-enters trigger sees it (ruling: they do not enter as noncreature permanents)', () => {
    const watcher = defineCard(
      'SYNTHETIC Watcher',
      'Enchantment',
      '{W}',
      'Whenever a creature you control enters, you gain 1 life.',
    );
    const g = scenario()
      .define(DANCE)
      .define(RELIC)
      .define(watcher)
      .seat(0)
      .hand(DANCE.name)
      .graveyard(RELIC.name)
      .battlefield(watcher.name)
      .battlefield('Plains', { count: 7 })
      .battlefield('Island')
      .library('Island')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(6);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(0, 41);
  });

  test('X 5 does not make them creatures (the line is "6 or more")', () => {
    const g = game([RELIC.name], 7);
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(5);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(RELIC.name, 'battlefield', { seat: 0 });
    g.expect.derived(RELIC.name, { types: ['artifact'] });
  });

  test('a card with {X} in its mana cost counts as 0 in the graveyard (ruling: X is 0 there)', () => {
    // {X}{X}: with X counted as 1 it would have mana value 2, more than the X of 1 announced; as 0 it is a legal target.
    const g = game([BOOK.name], 3);
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(1);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const offered = (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
    expect(offered).toEqual([g.id({ name: BOOK.name, zone: 'graveyard' })]);
    g.act(0).chooseTargets(BOOK.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BOOK.name, 'battlefield', { seat: 0 });
  });

  test('an effect that later sets power and toughness overrides the 4/4 (ruling)', () => {
    const shrink = defineCard(
      'SYNTHETIC Shrink',
      'Sorcery',
      '{U}',
      'Target creature has base power and toughness 1/1 until end of turn.',
    );
    const g = scenario()
      .define(DANCE)
      .define(RELIC)
      .define(shrink)
      .seat(0)
      .hand(DANCE.name, shrink.name)
      .graveyard(RELIC.name)
      .battlefield('Plains', { count: 7 })
      .battlefield('Island', { count: 2 })
      .library('Island')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DANCE.name);
    g.act(0).chooseX(6);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt(RELIC.name, 4, 4);
    g.act(0).cast(shrink.name, { targets: [RELIC.name], pay: true });
    g.passAll();
    g.expect.pt(RELIC.name, 1, 1);
  });
});
