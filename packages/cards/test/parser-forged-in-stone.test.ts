// The Forged in Stone grammar: the replacement of Containment Priest, the token of Nahiri's last ability and its attach, the imprint search and count of Strata Scythe. Card text
// shapes are those of the golden corpus rows; the names used here are SYNTHETIC.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';

const card = (typeLine: string, oracleText: string, extra: Record<string, unknown> = {}) =>
  importCard({
    oracleId: null,
    name: 'SYNTHETIC Probe',
    layout: 'normal',
    colorIdentity: [],
    relatedParts: [],
    faces: [
      {
        name: 'SYNTHETIC Probe',
        manaCost: '{3}',
        typeLine,
        oracleText,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
        ...extra,
      },
    ],
  } as never);

const unparsed = (typeLine: string, text: string, extra?: Record<string, unknown>) =>
  card(typeLine, text, extra).support.unparsed.map((u) => `${u.needs ?? ''}|${u.closestRule}`);

const planeswalker = (text: string) =>
  card('Legendary Planeswalker — Probe', text, { loyalty: '3' });

describe('Forged in Stone', () => {
  test('the token may get an Equipment', () => {
    const imported = planeswalker(
      '+2: Create a 1/1 white Kor Soldier creature token. You may attach an Equipment you control to it.',
    );
    expect(imported.support.unparsed).toEqual([]);
    expect(JSON.stringify(imported.definition.faces[0]?.abilities)).toContain('"kind":"attach"');
  });

  test('the named Equipment token with what it has', () => {
    expect(
      unparsed(
        'Legendary Planeswalker — Probe',
        '−10: Create a colorless Equipment artifact token named Stoneforged Blade. It has indestructible, "Equipped creature gets +5/+5 and has double strike," and equip {0}.',
        { loyalty: '3' },
      ),
    ).toEqual([]);
  });

  const walker = () =>
    planeswalker(
      '+2: Create a 1/1 white Kor Soldier creature token. You may attach an Equipment you control to it.\n−10: Create a colorless Equipment artifact token named Stoneforged Blade. It has indestructible, "Equipped creature gets +5/+5 and has double strike," and equip {0}.',
    ).definition;

  const game = (loyalty: number) =>
    scenario({ seats: 3 })
      .define(walker())
      .seat(0)
      .library('Island', 'Island')
      .battlefield('SYNTHETIC Probe', { counters: { loyalty } })
      .battlefield('Grizzly Bears', 'SYNTHETIC Blade')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();

  test('the +2 attaches an Equipment to the token, or none', () => {
    const g = game(3);
    g.act(0).activate('SYNTHETIC Probe', { ability: 0 });
    g.passAll();
    g.act(0).choosePermanents('SYNTHETIC Blade');
    g.expect.attached('SYNTHETIC Blade', 'Kor Soldier');
    const h = game(3);
    h.act(0).activate('SYNTHETIC Probe', { ability: 0 });
    h.passAll();
    h.act(0).choosePermanents();
    h.expect.attached('SYNTHETIC Blade', null);
  });

  test('the −10 token is an Equipment with what it says', () => {
    const g = game(10);
    g.act(0).activate('SYNTHETIC Probe', { ability: 1 });
    g.passAll();
    g.expect.zone('Stoneforged Blade', 'battlefield');
    g.act(0).activate('Stoneforged Blade').targets(['Grizzly Bears']).pay();
    g.passAll();
    g.expect.attached('Stoneforged Blade', 'Grizzly Bears');
    g.expect.pt('Grizzly Bears', 7, 7);
    const blade = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o?.token?.characteristics.name === 'Stoneforged Blade');
    expect(JSON.stringify(blade?.token?.abilities)).toContain('"kind":"indestructible"');
    expect(JSON.stringify(blade?.token?.abilities)).toContain('"kind":"doubleStrike"');
  });

  const IMPRINT =
    'Imprint — When ~ enters, search your library for a land card, exile it, then shuffle.\n';
  const BONUS =
    'Equipped creature gets +1/+1 for each land on the battlefield with the same name as the exiled card.\n';

  test('the imprint search and the count of the lands named like the exiled card', () => {
    const imported = card('Artifact — Equipment', `${IMPRINT}${BONUS}Equip {3}`);
    expect(imported.support).toMatchObject({ status: 'supported', unparsed: [] });
    const abilities = JSON.stringify(imported.definition.faces[0]?.abilities);
    expect(abilities).toContain('{"zone":"exile","linked":true,"count":1}');
    expect(abilities).toContain('{"kind":"linkedExileNameCount","cardType":"land"}');
  });

  test('one of the two abilities without the other is not supported', () => {
    expect(card('Artifact — Equipment', `${IMPRINT}Equip {3}`).support.status).toBe('unsupported');
    expect(card('Artifact — Equipment', `${BONUS}Equip {3}`).support.status).toBe('unsupported');
  });

  test('the lands of the whole table are counted once the land is exiled', () => {
    const scythe = card('Artifact — Equipment', `${IMPRINT}${BONUS}Equip {3}`).definition;
    const g = scenario({ seats: 4 })
      .define(scythe)
      .seat(0)
      .library('Forest', 'Island')
      .hand('SYNTHETIC Probe')
      .battlefield('Grizzly Bears', 'Forest', 'Forest', 'Forest', 'Plains', 'Plains', 'Plains')
      .seat(3)
      .library('Island')
      .battlefield('Forest')
      .build();
    g.act(0).cast('SYNTHETIC Probe').pay();
    g.passAll();
    g.act(0).chooseCards(g.id({ name: 'Forest', zone: 'library', seat: 0 }));
    g.act(0).activate('SYNTHETIC Probe').targets(['Grizzly Bears']).pay();
    g.passAll();
    // Three Forests of seat 0 and one of seat 3: the exiled Forest is not on the battlefield.
    g.expect.pt('Grizzly Bears', 6, 6);
  });
});
