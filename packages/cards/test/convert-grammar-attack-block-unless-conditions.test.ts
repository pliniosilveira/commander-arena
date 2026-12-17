// SYNTHETIC creatures carrying real Oracle lines (Relic Golem, Hazoret the Fervent, Technodrome, Patchwork Beastie, Slumbering Dragon): "~ can't attack or block unless <condition>."
// Pins CR 508.1a and 509.1a (a creature that can't attack or block unless a condition holds), 402.1 (a hand), 404.1 (a graveyard), 208.1 (power), 122.1 (counters), 205.2a (card types).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIB = Array.from({ length: 20 }, () => 'Plains');
const unless = (name: string, condition: string, power = '2') =>
  parsed(name, 'Creature — Golem', `~ can't attack or block unless ${condition}.`, {
    manaCost: '{3}',
    power,
    toughness: '4',
  });

const GOLEM = unless(
  'Synthetic Grudge Golem',
  'an opponent has eight or more cards in their graveyard',
);
const FERVENT = unless('Synthetic Hand Wraith', 'you have one or fewer cards in hand');
const DRIVE = unless('Synthetic Heavy Drive', 'its power is 6 or greater', '5');
const DRIVE_BIG = unless('Synthetic Heavy Drive Big', 'its power is 6 or greater', '6');
const BEASTIE = unless(
  'Synthetic Delirium Beast',
  'there are four or more card types among cards in your graveyard',
);
const DRAGON = unless('Synthetic Slumbering Wyrm', 'it has five or more +1/+1 counters on it');

function game(
  card: ReturnType<typeof unless>,
  options: {
    own?: readonly string[];
    opponent?: readonly string[];
    hand?: readonly string[];
    counters?: number;
  } = {},
): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(GOLEM)
    .define(FERVENT)
    .define(DRIVE)
    .define(DRIVE_BIG)
    .define(BEASTIE)
    .define(DRAGON)
    .seat(0)
    .library(...LIB)
    .hand(...(options.hand ?? []))
    .battlefield(
      card.name,
      options.counters === undefined ? {} : { counters: { '+1/+1': options.counters } },
    )
    .graveyard(...(options.own ?? []))
    .seat(1)
    .library(...LIB)
    .graveyard(...(options.opponent ?? []))
    .seat(2)
    .library(...LIB)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

const eight = Array.from({ length: 8 }, () => 'Island');

describe('"an opponent has eight or more cards in their graveyard"', () => {
  test('seven in an opponent graveyard: it cannot attack', () => {
    game(GOLEM, { opponent: eight.slice(1) }).expect.canAttack(GOLEM.name, false);
  });
  test('eight in an opponent graveyard: it attacks', () => {
    game(GOLEM, { opponent: eight }).expect.canAttack(GOLEM.name, true);
  });
  test('eight in the controller graveyard do not count', () => {
    game(GOLEM, { own: eight }).expect.canAttack(GOLEM.name, false);
  });
});

describe('"you have one or fewer cards in hand"', () => {
  test('two cards in hand: it cannot attack', () => {
    game(FERVENT, { hand: ['Plains', 'Plains'] }).expect.canAttack(FERVENT.name, false);
  });
  test('one card in hand: it attacks', () => {
    game(FERVENT, { hand: ['Plains'] }).expect.canAttack(FERVENT.name, true);
  });
});

describe('"its power is 6 or greater"', () => {
  test('power 5: it cannot attack', () => {
    game(DRIVE).expect.canAttack(DRIVE.name, false);
  });
  test('power 6: it attacks', () => {
    game(DRIVE_BIG).expect.canAttack(DRIVE_BIG.name, true);
  });
});

describe('"there are four or more card types among cards in your graveyard"', () => {
  test('three card types: it cannot attack', () => {
    game(BEASTIE, { own: ['Grizzly Bears', 'Sol Ring', 'Plains'] }).expect.canAttack(
      BEASTIE.name,
      false,
    );
  });
  test('four card types: it attacks', () => {
    game(BEASTIE, {
      own: ['Grizzly Bears', 'Sol Ring', 'Plains', 'Lightning Bolt'],
    }).expect.canAttack(BEASTIE.name, true);
  });
  test('four cards of one type are one type', () => {
    game(BEASTIE, {
      own: ['Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears'],
    }).expect.canAttack(BEASTIE.name, false);
  });
});

describe('"it has five or more +1/+1 counters on it"', () => {
  test('four counters: it cannot attack', () => {
    game(DRAGON, { counters: 4 }).expect.canAttack(DRAGON.name, false);
  });
  test('five counters: it attacks', () => {
    game(DRAGON, { counters: 5 }).expect.canAttack(DRAGON.name, true);
  });
});
