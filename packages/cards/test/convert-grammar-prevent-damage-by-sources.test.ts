import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of Champion Lancer, Argothian Pixies and Tresserhorn Skyknight (CR 615.1, 615.6, 609.7: the source of the damage).
describe('"Prevent all damage that would be dealt to ~ by <sources>."', () => {
  it('reads "by creatures" (Champion Lancer)', () => {
    const card = parsed(
      'SYNTHETIC Lancer',
      'Creature — Human Knight',
      'Prevent all damage that would be dealt to SYNTHETIC Lancer by creatures.',
      { manaCost: '{3}{W}', power: '2', toughness: '2' },
    );
    const text = JSON.stringify(card);
    expect(text).toContain('"preventDamageToThis"');
    expect(text).toContain('"sources"');
  });
  it('reads "by artifact creatures" (Argothian Pixies)', () => {
    const card = parsed(
      'SYNTHETIC Pixies',
      'Creature — Faerie',
      'Prevent all damage that would be dealt to SYNTHETIC Pixies by artifact creatures.',
      { manaCost: '{1}{G}', power: '2', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"artifact"');
  });
  it('reads "by creatures with first strike" (Tresserhorn Skyknight)', () => {
    const card = parsed(
      'SYNTHETIC Skyknight',
      'Creature — Zombie Knight',
      'Flying\nPrevent all damage that would be dealt to SYNTHETIC Skyknight by creatures with first strike.',
      { manaCost: '{3}{B}', power: '3', toughness: '3' },
    );
    expect(JSON.stringify(card)).toContain('"firstStrike"');
  });
});

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const LANCER = parsed(
  'SYNTHETIC Lancer',
  'Creature — Human Knight',
  'Prevent all damage that would be dealt to SYNTHETIC Lancer by artifact creatures.',
  { manaCost: '{3}{W}', power: '2', toughness: '2' },
);
const GOLEM = parsed('SYNTHETIC Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
});

describe('the sources of a prevention in play (CR 609.7)', () => {
  function fight(attacker: string) {
    const g = scenario({ seats: 2 })
      .define(LANCER)
      .define(GOLEM)
      .define(BEAR)
      .seat(0)
      .battlefield(attacker)
      .library(...FILLER)
      .seat(1)
      .battlefield('SYNTHETIC Lancer')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(attacker, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: { name: 'SYNTHETIC Lancer', seat: 1 }, attacker: { name: attacker, seat: 0 } },
    ]);
    g.advanceTo('endOfCombat');
    return g;
  }
  test('damage from an artifact creature is prevented, so the Lancer survives', () => {
    const g = fight('SYNTHETIC Golem');
    g.expect.zone('SYNTHETIC Lancer', 'battlefield');
  });
  test('damage from a source the filter does not name still kills it', () => {
    const g = fight('SYNTHETIC Bear');
    g.expect.zone('SYNTHETIC Lancer', 'graveyard');
  });
});
