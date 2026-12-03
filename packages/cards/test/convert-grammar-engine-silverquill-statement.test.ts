// Silverquill Statement deck (issue 189), group A: Deathbringer Liege, "Whenever you cast a black spell, you may destroy target creature if it's tapped."
// Pins: CR 603.5 (the "may" is asked as the ability resolves), CR 608.2c (the test of the target is read as the instruction comes up), CR 302.6 (tapped and untapped), CR 701.8 (destroy).
// Scryfall ruling (2010-06-15): the ability can target any creature; when it resolves, a tapped creature may be destroyed and an untapped one is left alone.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const LIEGE = real('Deathbringer Liege');
const BLACK_SPELL = parsed('SYNTHETIC Black Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const WHITE_SPELL = parsed('SYNTHETIC White Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const VICTIM = 'Grizzly Bears';

const game = (spell: string, victimTapped: boolean) =>
  scenario()
    .define(LIEGE)
    .define(BLACK_SPELL)
    .define(WHITE_SPELL)
    .seat(0)
    .battlefield(LIEGE.name, 'Swamp', 'Plains')
    .hand(spell)
    .seat(1)
    .library('Forest')
    .battlefield(VICTIM, { tapped: victimTapped })
    .at('precombatMain', { active: 0 })
    .build();

describe('Deathbringer Liege: destroy target creature if it is tapped', () => {
  test('the "it" of the trailing test is the target of the destroy, not the spell that triggered the ability (CR 608.2c)', () => {
    const triggered = LIEGE.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [];
    const destroy = JSON.stringify(triggered.find((a) => JSON.stringify(a).includes('"destroy"')));
    expect(destroy).toContain('"of":{"kind":"target","id":"t1"}');
    expect(destroy).not.toContain('triggerSubject');
  });

  test('a black spell cast, a tapped creature is destroyed when the player accepts (CR 603.5, 608.2c)', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('declining leaves the tapped creature alone', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('an untapped creature is not destroyed, even when the player accepts (CR 608.2c)', () => {
    const g = game(BLACK_SPELL.name, false);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('a spell that is not black does not trigger the destroy ability (it is the other ability, the tap, that a white spell triggers)', () => {
    const g = game(WHITE_SPELL.name, true);
    g.act(0).cast(WHITE_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });
});
