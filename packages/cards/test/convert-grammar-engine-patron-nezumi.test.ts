// Patron of the Nezumi: "Rat offering" (CR 702.48a-c) and "Whenever a permanent is put into an opponent's graveyard, that player loses 1 life." (CR 700.4, 404.1, 603.10a).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { fixtureNamed, parsed } from './convert-grammar-helpers';

const PATRON = real('Patron of the Nezumi');
const RAT = fixtureNamed('Typhoid Rats');
const BEARS = fixtureNamed('Grizzly Bears');
const STEAL = parsed(
  'SYNTHETIC Seize',
  'Instant',
  'Gain control of target creature until end of turn.',
  { manaCost: '{R}', colors: ['R'] },
);
const WRATH = parsed('SYNTHETIC Sweep', 'Sorcery', 'Destroy all creatures.', {
  manaCost: '{2}{W}{W}',
  colors: ['W'],
});
const SHATTER = parsed('SYNTHETIC Break', 'Instant', 'Destroy target artifact.', {
  manaCost: '{R}',
  colors: ['R'],
});
const RAISE = parsed('SYNTHETIC Rats', 'Instant', 'Create a 1/1 black Rat creature token.', {
  manaCost: '{B}',
  colors: ['B'],
});

/** Resolves the stack, ordering simultaneous triggers (CR 603.3b) as they are listed. */
function settle(g: ReturnType<ReturnType<typeof scenario>['build']>): void {
  g.passAll();
  const pending = g.state.pending;
  if (pending?.kind === 'orderTriggers') {
    g.act(pending.seat).orderTriggers(...pending.triggers.map((_t, i) => i));
    g.passAll();
  }
}

const swamps = (n: number) => Array.from({ length: n }, () => 'Swamp');
const filler = ['Swamp', 'Swamp', 'Swamp'];

describe('rat offering', () => {
  const game = (lands: number, turn: { active: 0 | 1 } = { active: 0 }) =>
    scenario()
      .define(PATRON)
      .seat(0)
      .library(...filler)
      .hand(PATRON.name)
      .battlefield(RAT.name, ...swamps(lands))
      .seat(1)
      .library(...filler)
      .at('precombatMain', { active: turn.active, turn: 2 })
      .build();

  test('sacrificing a Rat takes its mana cost, color included, off the total cost', () => {
    const g = game(7);
    const cast = g.act(0).cast(PATRON.name);
    g.act(0).choosePermanents(RAT.name);
    cast.pay();
    g.passAll();
    g.expect.zone(PATRON.name, 'battlefield', { seat: 0 });
    // {5}{B}{B} less the Rat's {B}: six of the seven lands.
    const untapped = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && !o.tapped,
    );
    expect(untapped).toHaveLength(2);
    g.expect.zone(RAT.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the offering is optional when the full cost can be paid', () => {
    const g = game(7);
    const cast = g.act(0).cast(PATRON.name);
    g.act(0).choosePermanents();
    cast.pay();
    g.passAll();
    g.expect.zone(PATRON.name, 'battlefield', { seat: 0 });
    g.expect.zone(RAT.name, 'battlefield', { seat: 0 });
  });

  test('a cast only the offering can pay for does not leave the offering to choice', () => {
    const g = game(6);
    g.act(0).cast(PATRON.name).pay();
    g.passAll();
    g.expect.zone(PATRON.name, 'battlefield', { seat: 0 });
    g.expect.zone(RAT.name, 'graveyard', { seat: 0 });
  });

  test('on an opponent turn it is cast as an instant by sacrificing a Rat', () => {
    const g = game(6, { active: 1 });
    g.act(1).pass();
    g.act(0).cast(PATRON.name).pay();
    g.passAll();
    g.expect.zone(PATRON.name, 'battlefield', { seat: 0 });
    g.expect.zone(RAT.name, 'graveyard', { seat: 0 });
  });

  test('cast from the command zone, the Rat also pays toward the commander tax', () => {
    const g = scenario()
      .define(PATRON)
      .seat(0)
      .library(...filler)
      .command(PATRON.name, { commander: true, casts: 1 })
      .battlefield(RAT.name, ...swamps(8))
      .seat(1)
      .library(...filler)
      .build();
    // {5}{B}{B} and {2} tax, less {B}: eight Swamps pay it only with the Rat.
    g.act(0).cast(PATRON.name).pay();
    g.passAll();
    g.expect.zone(PATRON.name, 'battlefield', { seat: 0 });
    g.expect.zone(RAT.name, 'graveyard', { seat: 0 });
  });

  test('a creature that is not a Rat cannot be offered', () => {
    const g = scenario()
      .define(PATRON)
      .seat(0)
      .library(...filler)
      .hand(PATRON.name)
      .battlefield(BEARS.name, ...swamps(7))
      .seat(1)
      .library(...filler)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).pass();
    expect(g.act(0).try.cast(PATRON.name).ok).toBe(false);
  });
});

describe("a permanent put into an opponent's graveyard", () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(PATRON)
      .define(STEAL)
      .define(WRATH)
      .define(SHATTER)
      .define(RAISE)
      .seat(0)
      .library(...filler)
      .hand(STEAL.name, WRATH.name, SHATTER.name, RAISE.name)
      .battlefield(
        PATRON.name,
        BEARS.name,
        'Plains',
        'Plains',
        'Plains',
        'Plains',
        'Mountain',
        'Swamp',
      )
      .seat(1)
      .library(...filler)
      .battlefield(RAT.name, 'Sol Ring')
      .seat(2)
      .library(...filler)
      .hand(BEARS.name)
      .battlefield(BEARS.name)
      .build();

  test('each permanent an opponent owns, creature or not, costs its owner 1 life', () => {
    const g = table();
    g.act(0)
      .cast(SHATTER.name, { targets: ['Sol Ring'] })
      .pay();
    settle(g);
    g.expect.life(0, 40);
    g.expect.life(1, 39);
    g.expect.life(2, 40);
  });

  test('a sweep that also destroys the Patron still counts every one (ruling)', () => {
    const g = table();
    g.act(0).cast(WRATH.name).pay();
    settle(g);
    // Patron and your Bears are yours: nothing for them. The Rat (seat 1) and the Bears (seat 2) each cost their owner 1.
    g.expect.life(0, 40);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test("a permanent you took that dies goes to its owner's graveyard", () => {
    const g = table();
    g.act(0)
      .cast(STEAL.name, { targets: [{ name: RAT.name, zone: 'battlefield' }] })
      .pay();
    settle(g);
    g.act(0).cast(WRATH.name).pay();
    settle(g);
    g.expect.life(1, 39);
    g.expect.life(0, 40);
  });

  test('a token you own does not count', () => {
    const g = table();
    g.act(0).cast(RAISE.name).pay();
    settle(g);
    g.act(0).cast(WRATH.name).pay();
    settle(g);
    // Only the two opposing creatures: the token you made goes to your graveyard.
    g.expect.life(0, 40);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
  });
});
