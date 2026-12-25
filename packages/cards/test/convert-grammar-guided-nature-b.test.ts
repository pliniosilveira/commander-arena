// Guided by Nature deck (issue 219), group B. Every card here is SYNTHETIC: its text is a real line of the deck (the name replaced by ~), run through `applyAction` with the scenario DSL,
// with 3 seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';

describe('"Each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand." (CR 101.4, 205.3m)', () => {
  const sifter = parsed(
    'SYNTHETIC Sifting Beast',
    'Creature — Elemental Beast',
    'When ~ enters, each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand.',
    { manaCost: '{G}', power: '5', toughness: '7', colors: ['G'] },
  );

  test('the parsed card asks each player for a type, then returns their own cards of it', () => {
    const b = scenario({ seats: 3 }).define(sifter);
    b.seat(0).hand(sifter.name).graveyard(BEARS).pool('G');
    b.seat(1).graveyard(BEARS);
    b.seat(2).graveyard(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(sifter.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Bear');
    g.act(1).chooseOption('Elf');
    g.act(2).chooseOption('Bear');
    g.act(0).chooseCards({ name: BEARS, seat: 0 });
    g.act(2).chooseCards({ name: BEARS, seat: 2 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'hand', { seat: 2 });
    g.expect.invariants();
  });
});

describe('"Each player sacrifices all artifacts, enchantments, and nonbasic lands they control. For each land sacrificed this way, ..." (CR 701.21a, 701.23)', () => {
  const wave = parsed(
    'SYNTHETIC Acid Tide',
    'Sorcery',
    'Each player sacrifices all artifacts, enchantments, and nonbasic lands they control. For each land sacrificed this way, its controller may search their library for a basic land card and put it onto the battlefield tapped. Then each player who searched their library this way shuffles.',
    { manaCost: '{G}', colors: ['G'] },
  );
  const karst = parsed('SYNTHETIC Karst', 'Land', '{T}: Add {C}.', {});

  test('the basic land stays, the nonbasic one is replaced by a tapped basic', () => {
    const b = scenario({ seats: 3 }).define(wave).define(karst);
    b.seat(0).hand(wave.name).battlefield('Forest').pool('G');
    b.seat(2).battlefield(karst.name).library('Swamp');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(wave.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.act(2).chooseCards({ name: 'Swamp', seat: 2 });
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.expect.zone(karst.name, 'graveyard', { seat: 2 });
    g.expect.zone('Swamp', 'battlefield', { seat: 2 });
    expect(g.state.objects[g.id({ name: 'Swamp', seat: 2 })]?.tapped).toBe(true);
    g.expect.invariants();
  });
});

describe('"Reinforce 3—{3}{G}" (CR 702.77a)', () => {
  const triad = parsed('SYNTHETIC Triad', 'Sorcery', 'Draw a card.\nReinforce 3—{3}{G}', {
    manaCost: '{3}{G}',
    colors: ['G'],
  });

  test('the parsed keyword is activated from the hand and puts three counters', () => {
    const b = scenario({ seats: 3 }).define(triad);
    b.seat(0).hand(triad.name).pool('GGGG');
    b.seat(2).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate(triad.name, { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 3 });
    g.expect.zone(triad.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
