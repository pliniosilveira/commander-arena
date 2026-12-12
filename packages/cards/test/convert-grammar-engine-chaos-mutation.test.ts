// "Exile any number of target creatures controlled by different players. For each creature exiled this way, its controller reveals cards from the top of their library until they reveal
// a creature card, puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order." (Chaos Mutation, The Ruinous Powers deck), read by
// `noun.any-number-targets-controllers` and `effect.each-exiled-controller-reveals-until-puts` and run through applyAction with three seats. Pins: CR 115.1 and 601.2c (targets with
// different controllers), CR 701.20 and 401.4 (reveal until, the rest on the bottom), CR 110.2a (the card enters under the revealer's control), CR 608.2h (the controller as the
// creature last was). The spell is SYNTHETIC (named so) with the real Oracle text.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Exile any number of target creatures controlled by different players. For each creature exiled this way, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then puts the rest on the bottom of their library in a random order.';
const SPELL = parsed('SYNTHETIC Chaos Swap', 'Sorcery', TEXT, { manaCost: '{R}' });
const BEARS = 'Grizzly Bears';
const RATS = 'Typhoid Rats';
const ISAMARU = 'Isamaru, Hound of Konda';

describe('the lowering', () => {
  test('exiles the targets, then each controller reveals from their own library as themselves', () => {
    const effect = SPELL.faces[0]?.spell?.effect;
    expect(effect?.kind).toBe('sequence');
    const text = JSON.stringify(effect);
    expect(text).toContain('"kind":"forEachPlayer"');
    expect(text).toContain('"runsAs":"each"');
    expect(text).toContain('"kind":"revealUntil"');
  });

  test('the slot takes any number of targets with different controllers', () => {
    const slot = SPELL.faces[0]?.spell?.targets?.[0];
    expect(slot?.anyNumber).toBe(true);
    expect(slot?.differentControllers).toBe(true);
  });
});

describe('Chaos Mutation style exile (CR 115.1, 701.20, 401.4, 110.2a)', () => {
  const board = () => {
    const b = scenario({ seats: 3 });
    b.define(SPELL);
    b.seat(0)
      .hand(SPELL.name)
      .pool('R')
      .library('Island', 'Island')
      .battlefield(BEARS, { label: 'mine' });
    b.seat(1).library('Forest', 'Swamp', ISAMARU, 'Plains').battlefield(RATS, { label: 'theirB' });
    b.seat(2).library('Mountain', 'Mountain').battlefield(RATS, { label: 'theirC' });
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('each exiled creature’s controller puts the first creature card of their library onto the battlefield under their control', () => {
    const g = board();
    g.act(0).cast(SPELL.name).targets(['mine', 'theirB']).pay();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(RATS, 'exile', { seat: 1 });
    g.expect.zone(ISAMARU, 'battlefield', { seat: 1 });
    // The rest of the cards revealed go to the bottom of that library; nothing is lost.
    for (const name of ['Forest', 'Swamp', 'Plains']) {
      g.expect.zone(name, 'library', { seat: 1 });
    }
    // The creature of seat 2 was not targeted.
    g.expect.zone(RATS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('a controller whose library holds no creature card reveals it all and puts nothing', () => {
    const g = board();
    g.act(0).cast(SPELL.name).targets(['theirC']).pay();
    g.passAll();
    g.expect.zone(RATS, 'exile', { seat: 2 });
    g.expect.zone('Mountain', 'library', { seat: 2 });
    g.expect.invariants();
  });
});
