// Cosmic Intervention and Day of the Dragons read from their real Oracle text (the corpus's golden.jsonl) with no override and played through applyAction at three seats.
// Pins: CR 614.1a and 611.2a (a replacement effect a spell makes for the turn: exile instead of a graveyard), CR 700.4 (a permanent that is exiled never dies), CR 603.7 and 603.7c (a delayed
// ability of its own returns each card at the beginning of the next end step), CR 111.8 (a token ceases to exist in exile), CR 110.2 and 400.7 (what returns is a new object),
// CR 607.2a (linked abilities: "the exiled cards"), CR 603.10a (a leaves-the-battlefield ability looks back in time), CR 701.21a (sacrifice).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const COSMIC = real('Cosmic Intervention');
const DAY = real('Day of the Dragons');
const SPIRIT_MAKER = parsed(
  'SYNTHETIC Spirit Maker',
  'Instant',
  'Create a 1/1 white Spirit creature token with flying.',
  { manaCost: '{W}' },
);
const SMASH = parsed('SYNTHETIC Smash Artifact', 'Instant', 'Destroy target artifact.', {
  manaCost: '{W}',
});
const PURGE = parsed('SYNTHETIC Purge', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{W}',
});
const DRAKE = parsed('SYNTHETIC Test Drake', 'Creature — Dragon', 'Flying', {
  manaCost: '{3}{R}',
  power: '2',
  toughness: '2',
});
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function builder(seat0: (b: ReturnType<typeof scenario>) => void): ScenarioGame {
  const b = scenario({ seats: 3 })
    .define(COSMIC)
    .define(DAY)
    .define(SPIRIT_MAKER)
    .define(SMASH)
    .define(PURGE);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  seat0(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Cosmic Intervention: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it ..."', () => {
  const cosmicGame = () =>
    builder((b) => {
      b.seat(0)
        .hand(COSMIC.name, BOLT, SPIRIT_MAKER.name, SMASH.name)
        .battlefield('Plains', { count: 6 })
        .battlefield('Mountain')
        .battlefield('Sol Ring', { label: 'my ring' })
        .battlefield(BEARS, { label: 'my bears' });
      b.seat(1).battlefield(BEARS, { label: 'their bears' }).battlefield('Sol Ring', {
        label: 'their ring',
      });
    });

  test('the spell is read as a replacement effect for the turn that returns the cards', () => {
    expect(JSON.stringify(COSMIC.faces[0]?.spell)).toContain('exileInsteadOfGraveyardThisTurn');
    expect(JSON.stringify(COSMIC.faces[0]?.spell)).toContain('"returnAtNextEndStep":true');
  });

  test('a creature of mine that would die is exiled, and comes back at the next end step under its owner', () => {
    const g = cosmicGame();
    g.act(0).cast(COSMIC.name, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: ['my bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a permanent that is not a creature is covered too (CR 614.1a: any permanent)', () => {
    const g = cosmicGame();
    g.act(0).cast(COSMIC.name, { pay: true });
    g.passAll();
    g.act(0).cast(SMASH.name, { targets: ['my ring'], pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'exile', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
  });

  test('another player\'s permanent is not covered: it goes to its owner\'s graveyard (CR 614.1a: "you control")', () => {
    const g = cosmicGame();
    g.act(0).cast(COSMIC.name, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: ['their bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.noObject(BEARS, { zone: 'battlefield', seat: 1 });
  });

  test('a token that would die is exiled and ceases to exist: nothing returns (CR 111.8), and it is covered when it enters after the spell resolved', () => {
    const g = cosmicGame();
    g.act(0).cast(COSMIC.name, { pay: true });
    g.passAll();
    g.act(0).cast(SPIRIT_MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone('Spirit', 'battlefield', { seat: 0 });
    g.act(0).cast(BOLT, { targets: ['Spirit'], pay: true });
    g.passAll();
    g.expect.noObject('Spirit');
    g.advanceTo('end');
    g.passAll();
    g.expect.noObject('Spirit');
  });

  test('the replacement lasts for this turn only: the turn after, the same kind of permanent dies', () => {
    const g = builder((b) => {
      b.seat(0)
        .hand(COSMIC.name, BOLT)
        .battlefield('Plains', { count: 4 })
        .battlefield('Mountain')
        .battlefield(BEARS, { label: 'my bears' });
    });
    g.act(0).cast(COSMIC.name, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(BOLT, { targets: ['my bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe('Day of the Dragons: "When ~ leaves the battlefield, sacrifice all Dragons you control. Then return the exiled cards to the battlefield under your control."', () => {
  const dayGame = () =>
    builder((b) => {
      b.seat(0)
        .hand(DAY.name, SPIRIT_MAKER.name, PURGE.name)
        .battlefield('Island', { count: 7 })
        .battlefield('Plains', { count: 2 })
        .battlefield(BEARS, { label: 'my bears' })
        .battlefield(ANGEL, { label: 'my angel' });
      b.seat(1).battlefield(BEARS, { label: 'their bears' });
      b.seat(2).battlefield(ANGEL, { label: 'their angel' });
    });

  test('the second ability is read as a sacrifice of every Dragon and the return of the linked exile', () => {
    const second = DAY.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'leavesBattlefield',
    );
    expect(JSON.stringify(second)).toContain('"subtypes":["Dragon"]');
    expect(JSON.stringify(second)).toContain('"kind":"linkedExile"');
    expect(JSON.stringify(DAY.faces[0]?.abilities[0])).toContain('"linked":true');
  });

  test('exiles my creatures and makes that many Dragons, tokens included; leaving returns only the cards', () => {
    const g = dayGame();
    g.act(0).cast(SPIRIT_MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone('Spirit', 'battlefield', { seat: 0 });
    g.act(0).cast(DAY.name, { pay: true });
    g.passAll();
    // Bears, Serra Angel and the Spirit token are exiled (the token ceases to exist) and three Dragons enter.
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 0 });
    g.expect.noObject('Spirit');
    expect(g.view(0).battlefield.filter((o) => o.name === 'Dragon')).toHaveLength(3);
    // The creatures of the other players were not exiled.
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 2 });
    g.act(0).cast(PURGE.name, { targets: [DAY.name], pay: true });
    g.passAll();
    g.expect.zone(DAY.name, 'graveyard', { seat: 0 });
    expect(g.view(0).battlefield.filter((o) => o.name === 'Dragon')).toHaveLength(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.noObject('Spirit');
    g.expect.invariants();
  });

  test('only the Dragons I control are sacrificed: the Dragon of another player stays (three seats)', () => {
    const g = builder((b) => {
      b.define(DRAKE);
      b.seat(0)
        .hand(PURGE.name)
        .battlefield('Plains')
        .battlefield(DAY.name, { label: 'day' })
        .battlefield(DRAKE.name, { label: 'my drake' });
      b.seat(1).battlefield(DRAKE.name, { label: 'their drake' });
      b.seat(2).battlefield(DRAKE.name, { label: 'other drake' });
    });
    g.act(0).cast(PURGE.name, { targets: ['day'], pay: true });
    g.passAll();
    g.expect.zone(DAY.name, 'graveyard', { seat: 0 });
    g.expect.zone(DRAKE.name, 'graveyard', { seat: 0 });
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 1 });
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});
