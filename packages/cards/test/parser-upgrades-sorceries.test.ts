// The sorceries of the Upgrades Unleashed Neon Dynasty Commander deck. The lines are the real Oracle text of the acceptance cards of the golden corpus (Collision of Realms), read through the
// whole pipeline; the others are near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-upgrades-sorceries.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read } from './parser-p5-helpers';

const COLLISION =
  'Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order.';

describe('"Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature ... reveals cards ... until they reveal a creature card ..."', () => {
  test('the real line: the engine shuffleOwnedRevealUntil of every player', () => {
    expect(read(COLLISION, 'sorcery').spell?.effect).toEqual({
      kind: 'shuffleOwnedRevealUntil',
      players: { kind: 'eachPlayer' },
      what: { types: ['creature'] },
      ifShuffled: { types: ['creature'], token: false },
      reveal: { types: ['creature'] },
    });
  });

  test('another card type is read the same way, with its own filters', () => {
    expect(
      read(
        COLLISION.replaceAll('creatures', 'artifacts')
          .replace('nontoken creature', 'nontoken artifact')
          .replace('reveal a creature card', 'reveal a land card'),
        'sorcery',
      ).spell?.effect,
    ).toEqual({
      kind: 'shuffleOwnedRevealUntil',
      players: { kind: 'eachPlayer' },
      what: { types: ['artifact'] },
      ifShuffled: { types: ['artifact'], token: false },
      reveal: { types: ['land'] },
    });
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      COLLISION.replace('Each player who shuffled', 'Each opponent who shuffled'),
      COLLISION.replace('a nontoken creature into', 'a creature into'),
      COLLISION.replace('a nontoken creature into', 'a nontoken land into'),
      COLLISION.replace('onto the battlefield', 'onto the battlefield tapped'),
      COLLISION.replace('onto the battlefield', 'into their hand'),
      COLLISION.replace('in a random order', 'in any order'),
      COLLISION.replace('Each player shuffles', 'You shuffle').replace('they own', 'you own'),
      COLLISION.replace('. Each player who shuffled', '. Then each player who shuffled'),
      COLLISION.replace(/ in a random order\.$/, ' in a random order, then draws a card.'),
    ]) {
      expect(read(text, 'sorcery').spell?.effect, text).toBeUndefined();
      expect(dropped(text, 'sorcery'), text).toBeDefined();
    }
  });
});

const SMOKE =
  'For each of up to X target creatures, create a red Aura enchantment token named Smoke Blessing attached to that creature. Those tokens have enchant creature and "When enchanted creature dies, it deals 1 damage to its controller and you create a Treasure token."';

describe('"For each of up to X target creatures, create a red Aura enchantment token named Smoke Blessing attached to that creature. Those tokens have enchant creature and ..."', () => {
  test('the real line: the engine createToken of the custom Aura, attached to each of up to X creatures', () => {
    const spell = read(SMOKE, 'sorcery').spell;
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        countX: true,
        min: 0,
      },
    ]);
    expect(spell?.x).toBe(true);
    expect(spell?.effect).toMatchObject({
      kind: 'createToken',
      count: 1,
      attachTo: { kind: 'target', id: 't1' },
      attachToEachTarget: true,
      token: {
        kind: 'custom',
        definition: {
          name: 'Smoke Blessing',
          types: ['enchantment'],
          subtypes: ['Aura'],
          colors: ['R'],
          abilities: [
            { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
            {
              kind: 'triggered',
              trigger: { kind: 'dies', what: { kind: 'attached' } },
            },
          ],
        },
      },
    });
  });

  test('the enchant line alone is read too, with no ability of its own', () => {
    const spell = read(
      'For each of up to X target creatures, create a red Aura enchantment token named Smoke Blessing attached to that creature. Those tokens have enchant creature.',
      'sorcery',
    ).spell;
    expect(spell?.effect).toMatchObject({ kind: 'createToken', attachToEachTarget: true });
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      SMOKE.replace('up to X target', 'up to two target'),
      SMOKE.replace('up to X target', 'X target'),
      SMOKE.replace('target creatures', 'target permanents'),
      SMOKE.replace('attached to that creature', 'attached to it'),
      SMOKE.replace(
        'create a red Aura enchantment token',
        'create two red Aura enchantment tokens',
      ),
      SMOKE.replace('Those tokens have enchant creature', 'Those tokens have enchant land'),
      SMOKE.replace('Those tokens have', 'The token has'),
      SMOKE.replace('For each of up to X target creatures, create', 'Create'),
    ]) {
      expect(read(text, 'sorcery').spell?.effect, text).toBeUndefined();
      expect(dropped(text, 'sorcery'), text).toBeDefined();
    }
  });
});
