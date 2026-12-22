import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of the Wall-type creatures that pay to attack: "{W}: ~ can attack this turn as though it didn't have defender." (CR 609.4, 702.3b, 508.1a).
describe('"~ can attack this turn as though it didn\'t have defender."', () => {
  it('reads an activated ability of the creature itself', () => {
    const card = parsed(
      'SYNTHETIC Wall',
      'Creature — Wall',
      "Defender\n{W}: SYNTHETIC Wall can attack this turn as though it didn't have defender.",
      { manaCost: '{1}{W}', power: '2', toughness: '3' },
    );
    const text = JSON.stringify(card);
    expect(text).toContain('"canAttackAsThoughNoDefender"');
    expect(text).toContain('"untilEndOfTurn"');
  });
  it('reads the pronoun of an earlier sentence', () => {
    const card = parsed(
      'SYNTHETIC Brute',
      'Creature — Giant',
      "Defender\n{7}: SYNTHETIC Brute gets +2/+0 and gains trample until end of turn. It can attack this turn as though it didn't have defender.",
      { manaCost: '{4}{R}', power: '4', toughness: '4' },
    );
    expect(JSON.stringify(card)).toContain('"canAttackAsThoughNoDefender"');
  });
  it('reads a trigger', () => {
    const card = parsed(
      'SYNTHETIC Garden',
      'Creature — Plant',
      "Defender\nWhenever an enchantment you control enters, SYNTHETIC Garden can attack this turn as though it didn't have defender.",
      { manaCost: '{2}{G}', power: '2', toughness: '2' },
    );
    expect(JSON.stringify(card)).toContain('"canAttackAsThoughNoDefender"');
  });
});

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const WALL = parsed(
  'SYNTHETIC Wall',
  'Creature — Wall',
  "Defender\n{W}: SYNTHETIC Wall can attack this turn as though it didn't have defender.",
  { manaCost: '{1}{W}', power: '2', toughness: '3' },
);

describe('the self rule change in play (CR 508.1a)', () => {
  const board = () =>
    scenario({ seats: 2 })
      .define(WALL)
      .seat(0)
      .battlefield('SYNTHETIC Wall', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  test('after paying, the defender can be declared as an attacker', () => {
    const g = board();
    g.act(0).activate('SYNTHETIC Wall', { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    expect(
      g.act(0).try.declareAttackers([{ attacker: 'SYNTHETIC Wall', target: { player: 1 } }]).ok,
    ).toBe(true);
  });
  test('without paying, it can not', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    expect(
      g.act(0).try.declareAttackers([{ attacker: 'SYNTHETIC Wall', target: { player: 1 } }]).ok,
    ).toBe(false);
  });
});
