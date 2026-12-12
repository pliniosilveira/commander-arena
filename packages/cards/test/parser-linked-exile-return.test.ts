// "Return all cards exiled with it to the battlefield under their owners' control" (Admonition Angel) and "Put each permanent card exiled with it onto the battlefield under the
// control of that card's owner" (Trove Warden) through the whole pipeline (CR 607.2a, 110.2a, 603.10a).
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const EXILE =
  'Landfall — Whenever a land you control enters, you may exile target nonland permanent other than this creature.';

describe("cards exiled with the permanent return under their owners' control", () => {
  test.each([
    "When this creature leaves the battlefield, return all cards exiled with it to the battlefield under their owners' control.",
    "When this creature dies, put each permanent card exiled with it onto the battlefield under the control of that card's owner.",
  ])('is read: %s', (text) => {
    // The return reads the link of an ability that exiles, so the face has one (the engine's validation asks for it).
    const parsed = readAll(`${EXILE}\n${text}`, 'creature');
    expect(parsed.unparsed ?? []).toEqual([]);
    const json = JSON.stringify(parsed.abilities);
    expect(json).toContain('"kind":"linkedExile"');
    expect(json).toContain('"controller":"owner"');
  });

  test.each([
    'When this creature leaves the battlefield, return all cards exiled with it to the battlefield under your control.',
    "When this creature dies, put each card exiled with it onto the battlefield under the control of that card's owner.",
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(`${EXILE}\n${text}`, 'creature').unparsed.length).toBeGreaterThan(0);
  });
});
