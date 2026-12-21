// Shelob, Child of Ungoliant (spidersssss deck), read from its real Oracle text and run by the engine: "Whenever another creature dealt damage this turn by a Spider you controlled dies,
// create a token that's a copy of that creature, except it's a Food artifact with ..." Pins: CR 120.3 and 113.7a (the source is read as it was as it dealt the damage), CR 603.10a
// (the creature that died is read as it last was), CR 707.2, 707.9a and 707.9b (the copiable values and the exceptions), CR 205.1a (the creature types go with the card type).
// The near misses below are SYNTHETIC lines the grammar must not read.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const SHELOB = real('Shelob, Child of Ungoliant');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const board = () =>
  scenario({ seats: 3 })
    .define(SHELOB)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(SHELOB.name)
    .battlefield(SPIDER)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();

describe('Shelob, Child of Ungoliant', () => {
  test('other Spiders you control have deathtouch and ward {2}', () => {
    const g = board();
    g.expect.derived(SPIDER, { keywords: ['reach', 'deathtouch', 'ward'] });
    g.expect.derived(SHELOB.name, { keywords: ['deathtouch', 'ward'] });
  });

  test('a creature it killed in combat comes back as a Food copy under its controller (CR 707.9b, 205.1a)', () => {
    const g = board();
    g.playCombat({
      attack: [{ attacker: BEARS, target: { player: 0 } }],
      block: [{ blocker: SHELOB.name, attacker: BEARS }],
      until: 'postcombatMain',
    });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived(
      { name: BEARS, zone: 'battlefield' },
      { types: ['artifact'], subtypes: ['Food'], keywords: [] },
    );
    const food = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.token !== undefined && o.token !== null,
    );
    expect(food?.token?.abilities.some((a) => a.kind === 'activated')).toBe(true);
    g.expect.invariants();
  });

  test('a creature another Spider of yours damaged dies: a Food copy too', () => {
    const g = board();
    g.playCombat({
      attack: [{ attacker: BEARS, target: { player: 0 } }],
      block: [{ blocker: SPIDER, attacker: BEARS }],
      until: 'postcombatMain',
    });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived({ name: BEARS, zone: 'battlefield' }, { types: ['artifact'] });
  });

  test('the grammar reads the trigger and the copy', () => {
    const [trigger] = readAll(
      'Whenever another creature dealt damage this turn by a Spider you controlled dies, create a token that’s a copy of that creature, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types.',
      'creature',
    ).abilities;
    const json = JSON.stringify(trigger);
    expect(json).toContain('"dealtDamageThisTurnBy":{"subtypes":["Spider"],"controller":"you"}');
    expect(json).toContain('"other":true');
    expect(json).toContain('"setTypes":["artifact"]');
    expect(json).toContain('"addSubtypes":["Food"]');
    expect(json).toContain('"kind":"gainLife"');
  });

  test.each([
    'Whenever another creature dealt damage this turn by a Spider you control dies, draw a card.',
    'Whenever another creature dealt damage this turn by a Spider an opponent controlled dies, draw a card.',
    'Whenever another creature dealt combat damage this turn by a Spider you controlled dies, draw a card.',
    'Whenever another creature dies, create a token that’s a copy of that creature, except it’s a Food artifact with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types and abilities.',
    'Whenever another creature dies, create a token that’s a copy of that creature, except it’s a Food enchantment with "{2}, {T}, Sacrifice ~: You gain 3 life," and it loses all other card types.',
  ])('not read: %s', (text) => {
    expect(dropped(text, 'creature')).not.toEqual([]);
  });
});
