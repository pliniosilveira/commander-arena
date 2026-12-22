import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Spend this mana only to cast an artifact spell or activate an ability." (CR 106.6): the mana pays a spell of the named card type or any activated ability.
const TEXT = '{T}: Add {U}. Spend this mana only to cast an artifact spell or activate an ability.';
const BACKWARDS =
  '{T}: Add {C}. Spend this mana only to activate an ability or cast an artifact spell.';

describe('reads the restriction', () => {
  it.each([
    ['or activate an ability', TEXT],
    ['activate an ability or cast', BACKWARDS],
  ])('%s', (_label, text) => {
    const card = parsed('SYNTHETIC Tin Charm', 'Artifact', text, { manaCost: '{1}' });
    const json = JSON.stringify(card);
    expect(json).toContain('"alsoAnyAbility":true');
    expect(json).toContain('"types":["artifact"]');
  });
  it('reads a Tin Charm-like creature too', () => {
    const card = parsed(
      'SYNTHETIC Tin Smith',
      'Creature — Construct',
      '{T}: Add {R}. Spend this mana only to cast an artifact spell or activate an ability.',
      { manaCost: '{1}{R}', power: '1', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"alsoAnyAbility":true');
  });
});

const CHARM = parsed('SYNTHETIC Tin Charm', 'Artifact', TEXT, { manaCost: '{1}' });
const GADGET = parsed('SYNTHETIC Gadget', 'Artifact', '', { manaCost: '{U}' });
const RITE = parsed('SYNTHETIC Rite', 'Sorcery', 'You gain 1 life.', { manaCost: '{U}' });
const SINK = parsed('SYNTHETIC Sink', 'Artifact', '{U}: You gain 1 life.', { manaCost: '{1}' });
const FILLER = Array.from({ length: 12 }, () => 'Island');

const game = () =>
  scenario()
    .define(CHARM)
    .define(GADGET)
    .define(RITE)
    .define(SINK)
    .seat(0)
    .hand(GADGET.name, RITE.name)
    .battlefield(CHARM.name, SINK.name)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('what the mana pays for', () => {
  test('an artifact spell', () => {
    const g = game();
    g.expect.legal(0, { cast: GADGET.name });
    g.act(0).cast(GADGET.name, { pay: true });
    g.passAll();
    g.expect.zone(GADGET.name, 'battlefield', { seat: 0 });
  });
  test('an activated ability of any permanent', () => {
    const g = game();
    g.expect.legal(0, { activate: SINK.name });
  });
  test('not a spell of another type', () => {
    const g = game();
    g.act(0).tapForMana(CHARM.name);
    g.expect.illegal(0, { cast: RITE.name });
  });
});
