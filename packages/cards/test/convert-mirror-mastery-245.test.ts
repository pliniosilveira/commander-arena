// Avatar of Fury, Firespout, Invigorate, Magus of the Vineyard, Ray of Command, Trench Gorger and Vengeful Rebirth (issue 245, Mirror Mastery). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played at a table of three seats. Pins: CR 601.2f, 118.7a, 505.1, 603.2, 608.2b, 608.2c, 118.9, 119.7, 603.7, 613.1b, 601.2h (2016-06-08 rulings of Firespout).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const AVATAR = () => real('Avatar of Fury');
const MAGUS = () => real('Magus of the Vineyard');

describe('Avatar of Fury', () => {
  const game = (lands: number) => {
    const card = AVATAR();
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .battlefield(...Array<string>(lands).fill('Forest'))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('costs {R}{R} while one opponent controls seven lands', () => {
    const g = game(7);
    g.expect.legal(0, { cast: 'Avatar of Fury' });
    g.act(0).cast('Avatar of Fury', { pay: true });
    g.passAll();
    g.expect.zone('Avatar of Fury', 'battlefield');
  });

  test('costs the full eight mana with six lands', () => {
    game(6).expect.illegal(0, { cast: 'Avatar of Fury' });
  });
});

describe('Magus of the Vineyard', () => {
  test("each player gets {G}{G} at their own first main phase, the controller's opponents too", () => {
    const card = MAGUS();
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('upkeep', { active: 1, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.seats[1]?.manaPool.map((m) => m.color)).toEqual(['G', 'G']);
    expect(g.state.seats[0]?.manaPool).toEqual([]);
  });
});

describe('Vengeful Rebirth', () => {
  const game = (inGraveyard: string) => {
    const card = real('Vengeful Rebirth');
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .graveyard(inGraveyard)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  test('returns a nonland card and deals its mana value in damage, then exiles itself', () => {
    const g = game('Grizzly Bears');
    g.act(0).cast('Vengeful Rebirth', { targets: ['Grizzly Bears[0]', { player: 2 }], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(1);
    g.expect.life(2, 38);
    g.expect.zone('Vengeful Rebirth', 'exile');
  });

  test('a land card is returned and deals no damage', () => {
    const g = game('Island');
    g.act(0).cast('Vengeful Rebirth', { targets: ['Island', { player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 40);
    g.expect.zone('Vengeful Rebirth', 'exile');
    expect(g.state.seats[0]?.hand.length).toBe(1);
  });
});

describe('Firespout', () => {
  const run = (lands: readonly string[]) => {
    const card = real('Firespout');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield(...lands)
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Firespout', { pay: true });
    g.passAll();
    return g;
  };

  test('{R} only: the creatures without flying', () => {
    const g = run(['Mountain', 'Mountain', 'Mountain']);
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.expect.zone('Serra Angel', 'battlefield');
  });

  test('{G} only: the creatures with flying', () => {
    const g = run(['Forest', 'Forest', 'Forest']);
    g.expect.zone('Grizzly Bears', 'battlefield');
    expect(g.object('Serra Angel').damage).toBe(3);
  });

  test('{R} and {G}: both', () => {
    const g = run(['Forest', 'Forest', 'Mountain']);
    g.expect.zone('Grizzly Bears', 'graveyard');
    expect(g.object('Serra Angel').damage).toBe(3);
  });
});

describe('Invigorate', () => {
  const game = (lands: readonly string[], seats: 2 | 3 = 3) => {
    const card = real('Invigorate');
    let s = scenario({ seats })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Grizzly Bears', ...lands);
    s = s.seat(1).battlefield('Grizzly Bears');
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('with a Forest, a chosen opponent gains 3 life and no mana is paid', () => {
    const g = game(['Forest']);
    g.act(0).cast('Invigorate', { targets: ['Grizzly Bears[0]'], alternative: 'payMana' });
    g.act(0).chooseOption('seat:2');
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 43);
    expect(g.object('Grizzly Bears[0]').damage).toBe(0);
    expect(g.state.seats[0]?.manaPool).toEqual([]);
    expect(g.object('Forest').tapped).toBe(false);
    g.expect.zone('Invigorate', 'graveyard');
  });

  test('a single opponent is not asked about', () => {
    const g = game(['Forest'], 2);
    g.act(0).cast('Invigorate', {
      targets: ['Grizzly Bears[0]'],
      alternative: 'payMana',
      pay: true,
    });
    g.passAll();
    g.expect.life(1, 43);
    g.expect.zone('Invigorate', 'graveyard');
  });

  test('without a Forest the alternative cost is not offered', () => {
    game(['Mountain']).expect.illegal(0, { cast: 'Invigorate', alternative: 'payMana' });
  });
});

describe('Ray of Command', () => {
  const game = (active: 0 | 2) => {
    const card = real('Ray of Command');
    return scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield('Grizzly Bears', { tapped: true })
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active, turn: 3 })
      .build();
  };

  test('untaps and steals with haste', () => {
    const g = game(0);
    g.act(0).cast('Ray of Command', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    expect(g.object('Grizzly Bears').tapped).toBe(false);
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears', { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 38);
  });

  test('taps the creature as control goes back at the end of the turn', () => {
    const g = game(2);
    g.act(2).pass();
    g.act(0).cast('Ray of Command', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.tapped('Grizzly Bears', false);
    g.advanceTo('upkeep', { turn: 4 });
    g.expect.tapped('Grizzly Bears', true);
  });
});

describe('Trench Gorger', () => {
  const game = () => {
    const card = real('Trench Gorger');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .library('Forest', 'Plains', 'Grizzly Bears', 'Mountain')
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Trench Gorger', { pay: true });
    g.passAll();
    return g;
  };

  test('takes base power and toughness from the land cards exiled', () => {
    const g = game();
    g.act(0).accept();
    g.act(0).chooseCards('Forest', 'Plains');
    g.passAll();
    g.expect.pt('Trench Gorger', 2, 2);
    g.expect.zone('Forest', 'exile');
    g.expect.zone('Plains', 'exile');
    g.expect.zone('Mountain', 'library');
  });

  test('stays 6/6 when the player does not search', () => {
    const g = game();
    g.act(0).decline();
    g.passAll();
    g.expect.pt('Trench Gorger', 6, 6);
  });

  test('is 0/0 and dies when the search exiles nothing', () => {
    const g = game();
    g.act(0).accept();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone('Trench Gorger', 'graveyard');
  });
});
