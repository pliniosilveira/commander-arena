// "Dies or is put into the command zone" with the counters it had: Reyhan, Last of the Abzan, read from its real Oracle text (a SYNTHETIC card, as the golden corpus does not carry it yet).
// "~ enters with three +1/+1 counters on it. Whenever a creature you control dies or is put into the command zone, if it had one or more +1/+1 counters on it, you may put that many
// +1/+1 counters on target creature." CR 603.10a (leaves-the-battlefield abilities look back in time), CR 603.4 (the intervening "if"), CR 122.1, CR 700.4 (dies).
// The command zone half is a commander moved from the battlefield to its owner's hand by an effect and put into the command zone instead (CR 903.9b, as pinned by the engine's
// scenario-21 test; checked against the rules text only as far as that test cites it, the repository's copy of the CR not being present in this session).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const REYHAN = parsed(
  'SYNTHETIC Parsed Reyhan',
  'Legendary Creature — Human Warrior',
  '~ enters with three +1/+1 counters on it.\nWhenever a creature you control dies or is put into the command zone, if it had one or more +1/+1 counters on it, you may put that many +1/+1 counters on target creature.',
  { manaCost: '{1}{W}{B}{G}', colors: ['W', 'B', 'G'], power: '0', toughness: '0' },
);

const BEARS = 'Grizzly Bears';
const ISAMARU = 'Isamaru, Hound of Konda';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

// SYNTHETIC: a spell that returns a creature to its owner's hand, to send a commander toward the command zone.
const bounce = parsed(
  'SYNTHETIC Bounce Creature',
  'Instant',
  "Return target creature to its owner's hand.",
  { manaCost: '{U}', colors: ['U'] },
);

describe('Reyhan, Last of the Abzan: the AST', () => {
  test('one trigger on the battlefield departure to a graveyard or the command zone, with the counters it had', () => {
    expect(REYHAN.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: {
          kind: 'leavesBattlefield',
          what: expect.objectContaining({ controller: 'you', hasCounter: '+1/+1' }),
          to: ['graveyard', 'command'],
        },
        effect: expect.objectContaining({
          kind: 'addCounters',
          count: { kind: 'countersOn', of: { kind: 'triggerSubject' }, counter: '+1/+1' },
        }),
      }),
    );
  });
});

describe('Reyhan, Last of the Abzan: the engine runs it', () => {
  const dying = (counters: Record<string, number>) =>
    scenario()
      .define(REYHAN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REYHAN.name, { label: 'reyhan', counters: { '+1/+1': 3 } })
      .battlefield(BEARS, { label: 'bears', counters })
      .battlefield(BEARS, { label: 'other' })
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();

  test('a creature I control dies with two +1/+1 counters: I may put two on a target creature (CR 603.10a)', () => {
    const g = dying({ '+1/+1': 2 });
    g.act(1).cast('Murder', { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).chooseTargets('other');
    g.passAll();
    g.act(0).accept();
    g.expect.counters('other', { '+1/+1': 2 });
  });

  test('I may decline', () => {
    const g = dying({ '+1/+1': 2 });
    g.act(1).cast('Murder', { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).chooseTargets('other');
    g.passAll();
    g.act(0).decline();
    g.expect.counters('other', {});
  });

  test('a creature with no +1/+1 counters dies: nothing triggers (CR 603.4)', () => {
    const g = dying({});
    g.act(1).cast('Murder', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.pending('priority', 0);
    g.expect.counters('other', {});
  });

  test('only the counters of the kind named count', () => {
    const g = dying({ stun: 1 });
    g.act(1).cast('Murder', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters('other', {});
  });

  test('a creature an opponent controls dying with counters does not trigger it', () => {
    const g = scenario()
      .define(REYHAN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REYHAN.name, { counters: { '+1/+1': 3 } })
      .battlefield(BEARS, { label: 'mine' })
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 3 } })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast('Murder', { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters('mine', {});
  });

  test("with three seats, only my own creatures count, not any opponent's", () => {
    const g = scenario({ seats: 3 })
      .define(REYHAN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REYHAN.name, { counters: { '+1/+1': 3 } })
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'one', counters: { '+1/+1': 1 } })
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'two', counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast('Murder', { targets: ['two'], pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters('mine', {});
  });

  test('Reyhan enters with three +1/+1 counters (CR 614.1c)', () => {
    const g = scenario()
      .define(REYHAN)
      .seat(0)
      .library(...LIBRARY)
      .hand(REYHAN.name)
      .battlefield('Plains', 'Swamp', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(REYHAN.name, { pay: true });
    g.passAll();
    g.expect.counters(REYHAN.name, { '+1/+1': 3 });
  });

  test('my commander with counters goes to the command zone instead of my hand: it counts (CR 903.9b, 603.10a)', () => {
    const g = scenario()
      .define(REYHAN)
      .define(bounce)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REYHAN.name, { counters: { '+1/+1': 3 } })
      .battlefield(ISAMARU, { commander: true, label: 'cmd', counters: { '+1/+1': 2 } })
      .battlefield(BEARS, { label: 'other' })
      .seat(1)
      .library(...LIBRARY)
      .hand('SYNTHETIC Bounce Creature')
      .battlefield('Island')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast('SYNTHETIC Bounce Creature', { targets: ['cmd'], pay: true });
    g.passAll();
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(ISAMARU, 'command', { seat: 0 });
    g.act(0).chooseTargets('other');
    g.passAll();
    g.act(0).accept();
    g.expect.counters('other', { '+1/+1': 2 });
  });

  test('a commander that dies is one event, not two: the trigger runs once', () => {
    const g = scenario()
      .define(REYHAN)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REYHAN.name, { counters: { '+1/+1': 3 } })
      .battlefield(ISAMARU, { commander: true, label: 'cmd', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'other' })
      .seat(1)
      .library(...LIBRARY)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast('Murder', { targets: ['cmd'], pay: true });
    g.passAll();
    g.act(0).sendToCommandZone();
    g.act(0).chooseTargets('other');
    g.passAll();
    g.act(0).accept();
    g.expect.counters('other', { '+1/+1': 1 });
    g.expect.stack([]);
    expect(g.state.pending?.kind).toBe('priority');
  });
});
