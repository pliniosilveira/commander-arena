// Brooding Saurian, Capricious Efreet, Fell Shepherd, Foster, Reincarnation and Widespread Panic (issue 241, Power Hungry). The REAL Oracle texts (the golden corpus) go through the
// grammar with no override and are played at a table of three seats; the other cards are SYNTHETIC but for the basic lands and Grizzly Bears. Pins: CR 613.1b (control back to
// owners), CR 608.2b (random pick among legal targets), CR 700.4 (cards that went to the graveyard from the battlefield this turn), CR 701.20 (reveal until), CR 603.7 (delayed
// triggered ability), CR 701.24 (a shuffle its controller caused).
import { readFileSync } from 'node:fs';
import { type CardDefinition, type SeatId, validateCard, type Zone } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SAURIAN = real('Brooding Saurian');
const EFREET = real('Capricious Efreet');
const SHEPHERD = real('Fell Shepherd');
const FOSTER = real('Foster');
const REINCARNATION = real('Reincarnation');
const PANIC = real('Widespread Panic');

const BEAST = parsed('SYNTHETIC Beast', 'Creature — Beast', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const WRATH = parsed('SYNTHETIC Wrath', 'Sorcery', 'Destroy all creatures.', { manaCost: '{1}' });
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{1}' });
const FETCH = parsed(
  'SYNTHETIC Fetch',
  'Sorcery',
  'Search your library for a basic land card, put it into your hand, then shuffle.',
  { manaCost: '{1}' },
);
const STEAL = parsed('SYNTHETIC Steal', 'Sorcery', 'Gain control of target creature.', {
  manaCost: '{1}',
});
const GOBLINS = parsed('SYNTHETIC Goblins', 'Sorcery', 'Create a 1/1 red Goblin creature token.', {
  manaCost: '{1}',
});

const CARDS = [SAURIAN, EFREET, SHEPHERD, FOSTER, REINCARNATION, PANIC];
const OTHERS = [BEAST, WRATH, KILL, FETCH, STEAL, GOBLINS];
const LIBRARY = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'];
const named = (
  g: ReturnType<ReturnType<typeof scenario>['build']>,
  name: string,
  zone: Zone,
  seat: SeatId,
) => g.find({ name, zone, seat }).length;

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of [...CARDS, ...OTHERS]) s = s.define(card);
  for (const seat of [1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card), card.name).toEqual([]);
});

describe('Brooding Saurian', () => {
  test('at each end step every player gets back the nontoken permanents they own, not the tokens', () => {
    const g = base()
      .seat(0)
      .battlefield(SAURIAN.name)
      .seat(1)
      .hand(STEAL.name, STEAL.name, GOBLINS.name)
      .pool({ C: 3 })
      .seat(2)
      .battlefield(BEAST.name, { label: 'beast' })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(GOBLINS.name).pay();
    g.passAll();
    g.act(1).cast(`${STEAL.name}[0]`).targets(['beast']).pay();
    g.passAll();
    g.act(1).cast(STEAL.name).targets([SAURIAN.name]).pay();
    g.passAll();
    expect(named(g, BEAST.name, 'battlefield', 1)).toBe(1);
    expect(named(g, SAURIAN.name, 'battlefield', 1)).toBe(1);
    g.advanceTo('end');
    g.passAll();
    expect(named(g, BEAST.name, 'battlefield', 2)).toBe(1);
    expect(named(g, SAURIAN.name, 'battlefield', 0)).toBe(1);
    expect(named(g, 'Goblin', 'battlefield', 1)).toBe(1);
  });
});

describe('Capricious Efreet', () => {
  test('at your upkeep one of the chosen permanents is destroyed', () => {
    const g = base()
      .seat(0)
      .battlefield(EFREET.name, { label: 'efreet' })
      .seat(1)
      .battlefield(BEAST.name, { label: 'one' })
      .seat(2)
      .battlefield(BEAST.name, { label: 'two' })
      .at('precombatMain', { active: 2 })
      .build();
    const ids = ['efreet', 'one', 'two'].map((l) => g.id(l));
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).chooseTargets('efreet', 'one', 'two');
    g.passAll();
    const lost = ids.filter((id) => g.state.objects[id]?.zone !== 'battlefield');
    expect(lost).toHaveLength(1);
  });
});

describe('Fell Shepherd', () => {
  test('combat damage returns the creature cards that went to your graveyard from the battlefield', () => {
    const g = base()
      .seat(0)
      .battlefield(SHEPHERD.name, { label: 'shepherd' })
      .battlefield(BEAST.name, { label: 'mine' })
      .graveyard(BEAST.name, { label: 'old' })
      .hand(KILL.name)
      .pool({ C: 1 })
      .seat(1)
      .battlefield(BEAST.name, { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    const old = g.id('old');
    g.act(0).cast(KILL.name).targets(['mine']).pay();
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'shepherd', target: { player: 2 } }]);
    g.advanceTo('combatDamage', { block: false });
    g.passAll();
    g.act(0).accept();
    const hand = g.state.seats[0]?.hand ?? [];
    expect(hand).toHaveLength(1);
    expect(g.state.objects[old]?.zone).toBe('graveyard');
    expect(g.state.seats[0]?.graveyard).toContain(old);
  });
});

describe('Foster', () => {
  const start = () =>
    base()
      .seat(0)
      .battlefield(FOSTER.name)
      .battlefield(BEAST.name, { label: 'mine' })
      .hand(KILL.name)
      .library('Island', 'Forest', 'Grizzly Bears', 'Plains')
      .pool({ C: 2 })
      .at('precombatMain', { active: 0 })
      .build();

  test('paying {1} reveals to a creature card: it goes to hand and the rest to the graveyard', () => {
    const g = start();
    g.act(0).cast(KILL.name).targets(['mine']).pay();
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    expect(named(g, 'Grizzly Bears', 'hand', 0)).toBe(1);
    expect(named(g, 'Island', 'graveyard', 0)).toBe(1);
    expect(named(g, 'Forest', 'graveyard', 0)).toBe(1);
    expect(g.state.seats[0]?.library).toHaveLength(1);
  });

  test('declining does nothing', () => {
    const g = start();
    g.act(0).cast(KILL.name).targets(['mine']).pay();
    g.passAll();
    g.act(0).decline();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    expect(g.state.seats[0]?.library).toHaveLength(4);
  });
});

describe('Reincarnation', () => {
  test('when the creature dies, its owner gets a creature card of their graveyard back, the caster choosing', () => {
    const g = base()
      .seat(0)
      .hand(REINCARNATION.name, KILL.name)
      .pool({ G: 3, C: 2 })
      .graveyard(BEAST.name)
      .seat(2)
      .battlefield(BEAST.name, { label: 'victim' })
      .graveyard('Grizzly Bears', { label: 'back' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(REINCARNATION.name).targets(['victim']).pay();
    g.passAll();
    g.act(0).cast(KILL.name).targets(['victim']).pay();
    g.passAll();
    g.act(0).chooseCards('back');
    g.passAll();
    const back = g.object({ name: 'Grizzly Bears', zone: 'battlefield' });
    expect(back.owner).toBe(2);
    expect(named(g, 'Grizzly Bears', 'battlefield', 2)).toBe(1);
    expect(named(g, BEAST.name, 'graveyard', 0)).toBe(1);
  });
});

describe('Reincarnation, other shapes', () => {
  const start = () =>
    base()
      .seat(0)
      .hand(REINCARNATION.name, KILL.name)
      .pool({ G: 3, C: 2 })
      .seat(2)
      .hand(GOBLINS.name)
      .pool({ C: 1 })
      .graveyard('Grizzly Bears', { label: 'back' })
      .battlefield(BEAST.name, { label: 'victim' })
      .at('precombatMain', { active: 2 })
      .build();

  test('a token that dies has an owner too: a card of that player’s graveyard comes back', () => {
    const g = start();
    g.act(2).cast(GOBLINS.name).pay();
    g.passAll();
    g.act(2).pass();
    g.act(0).cast(REINCARNATION.name).targets(['Goblin']).pay();
    g.passAll();
    g.act(2).pass();
    g.act(0).cast(KILL.name).targets(['Goblin']).pay();
    g.passAll();
    // One creature card in that graveyard: there is nothing to choose.
    expect(named(g, 'Grizzly Bears', 'battlefield', 2)).toBe(1);
  });

  test('the creature that died may be the one chosen', () => {
    const g = start();
    g.act(2).pass();
    g.act(0).cast(REINCARNATION.name).targets(['victim']).pay();
    g.passAll();
    g.act(2).pass();
    g.act(0).cast(KILL.name).targets(['victim']).pay();
    g.passAll();
    g.act(0).chooseCards({ name: BEAST.name, zone: 'graveyard', seat: 2 });
    g.passAll();
    expect(named(g, BEAST.name, 'battlefield', 2)).toBe(1);
  });
});

describe('Widespread Panic', () => {
  test('the player whose own spell shuffled their library puts a card from hand on top', () => {
    const g = base()
      .seat(0)
      .battlefield(PANIC.name)
      .seat(1)
      .hand(FETCH.name, 'Grizzly Bears')
      .pool({ C: 1 })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(FETCH.name).pay();
    g.passAll();
    g.act(1).chooseCards('Island[0]');
    g.passAll();
    g.act(1).chooseCards('Grizzly Bears');
    g.passAll();
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    expect(named(g, 'Grizzly Bears', 'library', 1)).toBe(1);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });
});
