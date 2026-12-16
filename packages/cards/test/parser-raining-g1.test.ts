// The Raining Cats and Dogs deck (issue 147), group 1: the lines of Brimaz, King of Oreskos and Nacatl War-Pride. The first line of each block is the real Oracle text read through the whole
// pipeline; the other lines are SYNTHETIC siblings and the near misses the grammar must not read (a token that joins the combat where the source does not attack or block, another
// number of blockers, a copy with an exception). The engine runs what is lowered in convert-grammar-engine-raining-g1.test.ts.
import { describe, expect, test } from 'vitest';

import { read, readAll } from './parser-p5-helpers';

const NOT_READ = (text: string, type: Parameters<typeof read>[1] = 'creature') => {
  const parsed = read(text, type);
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

const MOVED = { kind: 'moved' } as const;
const THIS = { kind: 'this' } as const;

describe('Brimaz, King of Oreskos: tokens that join the combat (CR 508.4, 506.3e, 509.3b)', () => {
  const ATTACKS =
    "Whenever ~ attacks, create a 1/1 white Cat Soldier creature token with vigilance that's attacking.";
  const BLOCKS =
    "Whenever ~ blocks a creature, create a 1/1 white Cat Soldier creature token with vigilance that's blocking that creature.";

  test('attacks: the token is made, then put into the combat attacking, untapped', () => {
    const [ability] = readAll(ATTACKS, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: THIS },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'createToken', count: 1 },
          { kind: 'enterAttacking', objects: MOVED },
        ],
      },
    });
    const effects = (ability as unknown as { effect: { effects: { tapped?: true }[] } }).effect
      .effects;
    expect(effects[0]?.tapped).toBeUndefined();
  });

  test('blocks a creature: the trigger is the one of each creature blocked, the token blocks that creature', () => {
    const [ability] = readAll(BLOCKS, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'blocks', what: THIS, blocksCreature: true },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'createToken', count: 1 },
          { kind: 'enterBlocking', objects: MOVED, blocking: { kind: 'triggerSources' } },
        ],
      },
    });
  });

  test('"blocks" alone stays the trigger of each blocker', () => {
    const [ability] = readAll('Whenever ~ blocks, draw a card.', 'creature').abilities;
    expect(ability).toMatchObject({ trigger: { kind: 'blocks', what: THIS } });
    expect(ability).not.toMatchObject({ trigger: { blocksCreature: true } });
  });

  test('"blocks a creature with flying": the token blocks the creature blocked', () => {
    readAll(
      "Whenever ~ blocks a creature with flying, create a 1/1 white Cat Soldier creature token that's blocking that creature.",
      'creature',
    );
  });

  test('"blocks a creature" with another effect', () => {
    readAll('Whenever ~ blocks a creature, draw a card.', 'creature');
  });

  test('not read: joining the combat where the source does not do it', () => {
    // A token blocking "that creature" after an attack, a token attacking after a block, and the words outside a trigger of the creature.
    NOT_READ(
      "Whenever ~ attacks, create a 1/1 white Cat Soldier creature token with vigilance that's blocking that creature.",
    );
    NOT_READ(
      "Whenever ~ blocks a creature, create a 1/1 white Cat Soldier creature token with vigilance that's attacking.",
    );
    NOT_READ(
      "Whenever ~ blocks, create a 1/1 white Cat Soldier creature token with vigilance that's blocking that creature.",
    );
    NOT_READ(
      "At the beginning of combat on your turn, create a 1/1 white Cat Soldier creature token with vigilance that's attacking.",
    );
    NOT_READ(
      "Whenever ~ blocks a creature, create a 1/1 white Cat Soldier creature token that's blocking it.",
    );
  });
});

describe('Nacatl War-Pride: must be blocked by exactly one creature, tokens that are copies of it (CR 509.1c, 508.4, 603.7c)', () => {
  test('the static ability is a restriction of ~', () => {
    const [ability] = readAll(
      '~ must be blocked by exactly one creature if able.',
      'creature',
    ).abilities;
    expect(ability).toEqual({
      kind: 'static',
      static: { kind: 'restriction', subject: THIS, restriction: 'mustBeBlockedByExactlyOne' },
    });
  });

  test('not read: another number of blockers, another subject', () => {
    NOT_READ('~ must be blocked by exactly two creatures if able.');
    NOT_READ('~ must be blocked by one creature if able.');
    NOT_READ('Creatures you control must be blocked by exactly one creature if able.');
  });

  const COPIES =
    'Whenever ~ attacks, create X tokens that are copies of it and that are tapped and attacking, where X is the number of creatures defending player controls. Exile the tokens at the beginning of the next end step.';

  test('the copies are made tapped, put into the combat, and exiled at the next end step', () => {
    const [ability] = readAll(COPIES, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: THIS },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'createToken',
            token: { kind: 'copyOf', object: THIS },
            count: {
              kind: 'countOf',
              filter: { types: ['creature'], controller: 'defendingPlayer' },
            },
            tapped: true,
          },
          { kind: 'enterAttacking', objects: MOVED },
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'exile', objects: MOVED },
          },
        ],
      },
    });
  });

  test('not read: the copies tapped and attacking outside an attack of the source, and the words after them', () => {
    NOT_READ(
      'At the beginning of combat on your turn, create X tokens that are copies of it and that are tapped and attacking, where X is the number of creatures you control.',
    );
    NOT_READ(
      'Whenever ~ attacks, create X tokens that are copies of it and that are tapped and attacking a player, where X is the number of creatures defending player controls.',
    );
    NOT_READ(
      'Whenever ~ attacks, create X tokens that are copies of it and that are attacking, where X is the number of creatures defending player controls.',
    );
  });
});
