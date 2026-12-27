import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "~ enters with an indestructible counter on it if you cast it from your hand." (the Myojin): the counters come only when its spell was cast from the hand (CR 614.1c, 601.2a, 122.6).
describe('reads the wordings', () => {
  it.each([
    '~ enters with an indestructible counter on it if you cast it from your hand.',
    '~ enters with a divinity counter on it if you cast it from your hand.',
    '~ enters with two -1/-1 counters on it if you cast it from your hand.',
    '~ enters the battlefield with a divinity counter on it if you cast it from your hand.',
  ])('%s', (text) => {
    const card = parsed('SYNTHETIC Spirit', 'Legendary Creature — Spirit', text, {
      manaCost: '{1}{U}',
      power: '2',
      toughness: '2',
    });
    expect(JSON.stringify(card)).toContain('"onlyIfCastFromHand":true');
  });
  it('reads the number and the kind', () => {
    const json = JSON.stringify(
      parsed(
        'SYNTHETIC Spirit',
        'Creature — Spirit',
        '~ enters with two -1/-1 counters on it if you cast it from your hand.',
        { manaCost: '{1}{U}', power: '3', toughness: '3' },
      ),
    );
    expect(json).toContain('"counter":"-1/-1"');
    expect(json).toContain('"count":2');
  });
});

const SPIRIT = parsed(
  'SYNTHETIC Hand Spirit',
  'Creature — Spirit',
  '~ enters with a divinity counter on it if you cast it from your hand.',
  { manaCost: '{1}', power: '2', toughness: '2' },
);
const RAISE = parsed(
  'SYNTHETIC Raise',
  'Sorcery',
  'Return target creature card from your graveyard to the battlefield.',
  { manaCost: '{1}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('the counter', () => {
  test('cast from the hand: it has the counter', () => {
    const g = scenario()
      .define(SPIRIT)
      .seat(0)
      .hand(SPIRIT.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SPIRIT.name, { pay: true });
    g.passAll();
    g.expect.zone(SPIRIT.name, 'battlefield');
    g.expect.counters(SPIRIT.name, { divinity: 1 });
  });
  test('put onto the battlefield without being cast: no counter', () => {
    const g = scenario()
      .define(SPIRIT)
      .define(RAISE)
      .seat(0)
      .hand(RAISE.name)
      .graveyard(SPIRIT.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RAISE.name, { pay: true, targets: [SPIRIT.name] });
    g.passAll();
    g.expect.zone(SPIRIT.name, 'battlefield');
    g.expect.counters(SPIRIT.name, {});
  });
});
