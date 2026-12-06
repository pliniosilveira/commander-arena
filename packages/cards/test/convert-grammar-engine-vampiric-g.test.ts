// Vampiric Bloodline deck, group G: Imposing Grandeur and Urge to Feed. The cards are the real ones from the golden corpus; the engine runs what is lowered, through applyAction.
// Rules cited are those the repository's own code already cites (CR 101.4, 608.2d, 903.3, 108.3, 202.3, 701.26a, 608.2c); they are not looked up here: the CR text is not in this checkout.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll, spellEffect } from './parser-p5-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const GRANDEUR = real('Imposing Grandeur');
const GRANDEUR_TEXT =
  'Each player may discard their hand and draw cards equal to the greatest mana value of a commander they own on the battlefield or in the command zone.';

describe('Imposing Grandeur: each player may discard their hand and draw cards equal to the greatest mana value of a commander they own on the battlefield or in the command zone', () => {
  test('reads as a question to each player, who is "you" in what they do, with the commander value limited to two zones (CR 101.4, 608.2d)', () => {
    expect(spellEffect(GRANDEUR_TEXT, 'sorcery')).toMatchObject({
      kind: 'playersMay',
      players: { kind: 'eachPlayer' },
      runsAs: 'chooser',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'discard' },
          {
            kind: 'draw',
            count: { kind: 'commanderManaValue', zones: ['battlefield', 'command'] },
          },
        ],
      },
    });
  });

  test('"they" is read only where the asked player is the one who acts', () => {
    expect(
      dropped(
        'Target player draws cards equal to the greatest mana value of a commander they own on the battlefield or in the command zone.',
        'sorcery',
      ),
    ).toBeDefined();
    expect(
      readAll(
        'Each player may discard their hand and draw cards equal to the greatest mana value of a commander they own on the battlefield or in the command zone.',
        'sorcery',
      ),
    ).toBeDefined();
  });

  const table = () =>
    scenario({ seats: 3 })
      .define(GRANDEUR)
      .seat(0)
      .hand(GRANDEUR.name, 'Plains', 'Plains')
      .battlefield('Mountain', { count: 5 })
      .command('Yargle, Glutton of Urborg', { commander: true }) // mana value 4
      .library(...FILLER)
      .seat(1)
      .hand('Plains', 'Plains', 'Plains')
      .battlefield('Isamaru, Hound of Konda', { commander: true }) // mana value 1
      .library(...FILLER)
      .seat(2)
      .hand('Plains')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('each player who accepts discards their hand and draws their own commander value, with three seats (CR 903.3, 108.3, 202.3)', () => {
    const g = table();
    g.act(0).cast(GRANDEUR.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    // Seat 0: a commander in the command zone (4); seat 1: one on the battlefield (1); seat 2: none (0).
    expect(g.state.seats[0]?.hand).toHaveLength(4);
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(3);
    expect(g.state.seats[2]?.hand).toHaveLength(0);
    expect(g.state.seats[2]?.graveyard).toHaveLength(1);
    g.expect.invariants();
  });

  test('a player who declines keeps their hand and draws nothing', () => {
    const g = table();
    g.act(0).cast(GRANDEUR.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.act(1).accept();
    g.act(2).decline();
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    expect(g.state.seats[2]?.hand).toHaveLength(1);
  });

  test('a commander that is in neither zone is not counted', () => {
    const g = scenario()
      .define(GRANDEUR)
      .seat(0)
      .hand(GRANDEUR.name, 'Plains')
      .battlefield('Mountain', { count: 5 })
      .graveyard('Yargle, Glutton of Urborg')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(GRANDEUR.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(1).decline();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });
});

const URGE = real('Urge to Feed');
const URGE_TEXT =
  'Target creature gets -3/-3 until end of turn. You may tap any number of untapped Vampire creatures you control. If you do, put a +1/+1 counter on each of those Vampires.';

const VAMPIRE = parsed('SYNTHETIC Parsed Vampire', 'Creature — Vampire', '', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '2',
  toughness: '2',
});

describe('Urge to Feed: -3/-3, then tap any number of untapped Vampires you control and put a +1/+1 counter on each of those Vampires', () => {
  test('reads as the shrink, a tap of a chosen set, and counters on the creatures that tap tapped, if it tapped any (CR 701.26a, 608.2c)', () => {
    expect(spellEffect(URGE_TEXT, 'instant')).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'modifyPt',
          objects: { kind: 'target', id: 't1' },
          power: -3,
          toughness: -3,
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'tap',
          objects: {
            kind: 'choose',
            filter: { types: ['creature'], subtypes: ['Vampire'], controller: 'you' },
            anyNumber: true,
          },
        },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: {
            kind: 'addCounters',
            objects: { kind: 'tappedThisWay' },
            counter: '+1/+1',
            count: 1,
          },
        },
      ],
    });
  });

  test('"each of those" names a group only where something before it tapped one', () => {
    expect(dropped('Put a +1/+1 counter on each of those Vampires.', 'instant')).toBeDefined();
    expect(
      dropped(
        'You may tap any number of untapped Vampire creatures you control. If you do, put a +1/+1 counter on each of those Wizards you control.',
        'instant',
      ),
    ).toBeDefined();
  });

  const table = () =>
    scenario({ seats: 3 })
      .define(URGE)
      .define(VAMPIRE)
      .seat(0)
      .hand(URGE.name)
      .battlefield('Swamp', { count: 2 })
      .battlefield(VAMPIRE.name, { label: 'v1' })
      .battlefield(VAMPIRE.name, { label: 'v2' })
      .battlefield(VAMPIRE.name, { label: 'v3', tapped: true })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .library(...FILLER)
      .seat(1)
      .battlefield(VAMPIRE.name, { label: 'theirs' })
      .battlefield('Serra Angel', { label: 'angel' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the question offers only your untapped Vampires; the ones tapped get a counter, the others and the target do not', () => {
    const g = table();
    g.act(0).cast(URGE.name, { targets: ['angel'], pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected a choice of permanents');
    expect(d).toMatchObject({ seat: 0, min: 0, max: 2 });
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents('v1');
    g.expect.tapped('v1');
    g.expect.counters('v1', { '+1/+1': 1 });
    g.expect.counters('v2', {});
    g.expect.counters('v3', {});
    g.expect.counters('theirs', {});
    g.expect.counters('bears', {});
    g.expect.pt('angel', 1, 1);
    g.expect.invariants();
  });

  test('tapping both untapped Vampires puts a counter on each', () => {
    const g = table();
    g.act(0).cast(URGE.name, { targets: ['angel'], pay: true });
    g.passAll();
    g.act(0).choosePermanents('v1', 'v2');
    g.expect.counters('v1', { '+1/+1': 1 });
    g.expect.counters('v2', { '+1/+1': 1 });
    g.expect.counters('v3', {});
    g.expect.pt('v1', 3, 3);
  });

  test('tapping none puts no counter ("if you do" is not true for none), and the target still shrinks', () => {
    const g = table();
    g.act(0).cast(URGE.name, { targets: ['angel'], pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.counters('v1', {});
    g.expect.counters('v2', {});
    g.expect.tapped('v1', false);
    g.expect.pt('angel', 1, 1);
  });
});
