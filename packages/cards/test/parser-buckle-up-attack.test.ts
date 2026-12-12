// Parhelion II, Ironsoul Enforcer and Aerial Surveyor (deck support): the real Oracle lines, names replaced by ~, and the near misses the grammar must not read.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Parhelion II: tokens that are attacking (CR 508.4, 110.5b)', () => {
  test('two untapped tokens put into the combat', () => {
    const parsed = readAll(
      'Whenever ~ attacks, create two 4/4 white Angel creature tokens with flying and vigilance that are attacking.',
      'creature',
    );
    const [ability] = parsed.abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
    });
    const effects = JSON.stringify(ability);
    expect(effects).toContain('"kind":"createToken"');
    expect(effects).toContain('"count":2');
    expect(effects).toContain('"kind":"enterAttacking"');
    expect(effects).not.toContain('"tapped":true');
  });

  test('"that are attacking a player" is not read (SYNTHETIC)', () => {
    expect(
      dropped(
        'Whenever ~ attacks, create two 4/4 white Angel creature tokens with flying that are attacking a player.',
        'creature',
      ).reason,
    ).toBeDefined();
  });

  test('outside an attack trigger of the creature it is not read (SYNTHETIC)', () => {
    expect(
      dropped(
        'At the beginning of combat on your turn, create two 4/4 white Angel creature tokens that are attacking.',
        'creature',
      ).reason,
    ).toBeDefined();
  });
});

describe('Ironsoul Enforcer: attacks alone, itself or a commander (CR 506.5)', () => {
  const text =
    'Whenever ~ or a commander you control attacks alone, return target artifact card from your graveyard to the battlefield.';

  test('one ability for each subject, the second not this creature', () => {
    const parsed = readAll(text, 'creature');
    expect(parsed.abilities).toHaveLength(2);
    const [self, commander] = parsed.abilities;
    expect(self).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' }, alone: true },
    });
    expect(commander).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'attacks',
        alone: true,
        what: { commander: true, controller: 'you', other: true },
      },
    });
    expect(JSON.stringify(commander)).toContain('"to":"battlefield"');
    expect(JSON.stringify(commander)).toContain('"zone":"graveyard"');
  });

  test('a commander of an opponent is not read (SYNTHETIC)', () => {
    expect(
      dropped(
        'Whenever ~ or a commander an opponent controls attacks alone, return target artifact card from your graveyard to the battlefield.',
        'creature',
      ).reason,
    ).toBeDefined();
  });
});

describe('Aerial Surveyor: defending player controls more lands (CR 508.5, 603.4)', () => {
  const text =
    'Whenever ~ attacks, if defending player controls more lands than you, search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle.';

  test('the intervening "if" is the engine condition', () => {
    const parsed = readAll(text, 'creature');
    const [ability] = parsed.abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      interveningIf: { kind: 'defendingPlayerHasMore', stat: 'lands' },
    });
    expect(JSON.stringify(ability)).toContain('"kind":"search"');
  });

  test('creatures count the same way (SYNTHETIC)', () => {
    const parsed = readAll(text.replace('lands than', 'creatures than'), 'creature');
    expect(JSON.stringify(parsed.abilities)).toContain('"stat":"creatures"');
  });

  test('it is not read after another trigger (SYNTHETIC)', () => {
    expect(
      dropped(
        'Whenever ~ enters, if defending player controls more lands than you, draw a card.',
        'creature',
      ).reason,
    ).toBeDefined();
  });
});
