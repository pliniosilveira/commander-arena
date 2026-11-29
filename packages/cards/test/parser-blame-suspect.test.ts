// Blame Game deck, suspect group: the real Oracle lines of Hot Pursuit, Nelly Borca, Impulsive Accuser and Havoc Eater read through the whole pipeline, the nodes they lower to, and the near
// misses the grammar must not read (SYNTHETIC lines say so). The engine runs what is lowered in scenario-xx-blame-suspect.test.ts.
import { describe, expect, test } from 'vitest';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const T1 = { kind: 'target', id: 't1' } as const;

describe('"Suspect target creature." (CR 701.60a)', () => {
  test('the real line of Nelly Borca suspects a target and goads every suspected creature', () => {
    const [ability] = readAll(
      'Whenever ~ attacks, suspect target creature. Then goad all suspected creatures.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'suspect', objects: T1 },
          {
            kind: 'goad',
            objects: {
              kind: 'each',
              filter: { types: ['creature'], suspected: true },
            },
          },
        ],
      },
    });
  });

  test('the real line of Hot Pursuit suspects an opponent creature and goads it while the permanent remains', () => {
    const [ability] = readAll(
      'When ~ enters, suspect target creature an opponent controls. As long as ~ remains on the battlefield, that creature is also goaded.',
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      targets: [{ id: 't1', what: { filter: { types: ['creature'], controller: 'opponent' } } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'suspect', objects: T1 },
          { kind: 'goad', objects: T1, whileSourceRemains: true },
        ],
      },
    });
  });

  test.each([
    ['When ~ enters, suspect target permanent.'],
    ['When ~ enters, suspect each creature.'],
    ['When ~ enters, suspect target player.'],
    ['When ~ enters, suspect target creature until end of turn.'],
  ])('another object or a duration is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).not.toBe('');
  });
});

describe('"... gain control of all goaded and/or suspected creatures until end of turn. Untap them. They gain haste until end of turn." (CR 701.15b, 701.60a, 613.1b)', () => {
  const TEXT =
    'At the beginning of combat on your turn, if two or more players have lost the game, gain control of all goaded and/or suspected creatures until end of turn. Untap them. They gain haste until end of turn.';

  test('the real line of Hot Pursuit is a group control change guarded by the number of players who lost', () => {
    const [ability] = readAll(TEXT, 'enchantment').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      interveningIf: { kind: 'playersLostAtLeast', count: 2 },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'gainControl',
            objects: {
              kind: 'each',
              filter: { types: ['creature'], goadedOrSuspected: true },
            },
            duration: 'untilEndOfTurn',
          },
          { kind: 'untap', objects: { kind: 'moved' } },
          {
            kind: 'grantKeyword',
            objects: { kind: 'moved' },
            keyword: { kind: 'haste' },
            duration: 'untilEndOfTurn',
          },
        ],
      },
    });
  });

  test.each([
    [
      'At the beginning of combat on your turn, if a player has lost the game, gain control of all goaded and/or suspected creatures until end of turn.',
    ],
    [
      'At the beginning of combat on your turn, if two or more players have lost the game, gain control of all creatures until end of turn.',
    ],
    [
      'At the beginning of combat on your turn, if two or more players have lost the game, gain control of all goaded creatures until end of turn.',
    ],
  ])('a near miss is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment').stoppedAt).not.toBe('');
  });
});

describe('"Whenever one or more creatures an opponent controls deal combat damage to one or more of your opponents, you and the controller of those creatures each draw a card." (CR 603.2c)', () => {
  const TEXT =
    'Whenever one or more creatures an opponent controls deal combat damage to one or more of your opponents, you and the controller of those creatures each draw a card.';

  test('the real line of Nelly Borca is one batch trigger and a draw by you and the controllers of its creatures', () => {
    const [ability] = readAll(TEXT, 'creature').abilities;
    expect(ability).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        what: { types: ['creature'], controller: 'opponent' },
        to: 'opponents',
      },
      effect: {
        kind: 'draw',
        player: { kind: 'all', of: [{ kind: 'you' }, { kind: 'triggerSourceControllers' }] },
        count: 1,
      },
    });
  });

  test('"those creatures" names nothing in an ability that is not about combat damage (SYNTHETIC)', () => {
    expect(
      dropped(
        'When ~ enters, you and the controller of those creatures each draw a card.',
        'creature',
      ).stoppedAt,
    ).not.toBe('');
  });

  test.each([
    [
      'Whenever one or more creatures an opponent controls deal combat damage to a player, you and the controller of those creatures each draw a card.',
    ],
    [
      'Whenever one or more creatures you control deal combat damage to one or more of your opponents, you and the controller of those creatures each draw a card.',
    ],
    [
      'Whenever one or more creatures an opponent controls deal combat damage to one or more of your opponents, you and the controller of those creatures each draw two cards.',
    ],
  ])('a near miss is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).not.toBe('');
  });
});

describe('"for each opponent, goad up to one target creature that opponent controls" and "the total power of creatures goaded this way" (CR 701.15a, 608.2c)', () => {
  const TEXT =
    'When ~ enters, for each opponent, goad up to one target creature that opponent controls. Put X +1/+1 counters on ~, where X is the total power of creatures goaded this way.';

  test('the real line of Havoc Eater is one slot with a target for each opponent, a goad and the counters', () => {
    const [ability] = readAll(TEXT, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      targets: [
        {
          id: 't1',
          what: { filter: { types: ['creature'], controller: 'opponent' } },
          onePerOpponent: true,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'goad', objects: T1 },
          {
            kind: 'addCounters',
            objects: { kind: 'this' },
            counter: '+1/+1',
            count: { kind: 'thisWay', what: 'goadedPower' },
          },
        ],
      },
    });
  });

  test.each([
    [
      'When ~ enters, for each opponent, goad up to one target creature that opponent controls. Put X +1/+1 counters on ~, where X is the total toughness of creatures goaded this way.',
    ],
    [
      'When ~ enters, for each opponent, suspect up to one target creature that opponent controls. Put X +1/+1 counters on ~, where X is the total power of creatures goaded this way.',
    ],
  ])('a near miss is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).not.toBe('');
  });
});

describe('a sentence that counts what nothing before it did is not supported (CR 608.2c)', () => {
  test('"the total power of creatures goaded this way" with no goad before it (SYNTHETIC)', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Counter Maker',
        manaCost: '{3}{R}',
        typeLine: 'Creature — Elemental',
        oracleText:
          'When SYNTHETIC Counter Maker enters, put X +1/+1 counters on SYNTHETIC Counter Maker, where X is the total power of creatures goaded this way.',
        power: '1',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"as long as ~ remains on the battlefield, that creature is also goaded" in a spell (SYNTHETIC)', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lasting Goad',
        manaCost: '{1}{R}',
        typeLine: 'Instant',
        oracleText:
          'Goad target creature. As long as SYNTHETIC Lasting Goad remains on the battlefield, that creature is also goaded.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
