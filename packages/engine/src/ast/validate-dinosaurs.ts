/**
 * Checks of the Dinosaurs slice (D-145): the shapes of the statics, keywords, effects and costs that slice adds, and what they need of
 * the card they are printed on. `validate.ts` and `validate-parts.ts` call into this file for the kinds they do not know themselves.
 */
import type { CardFace } from '../cards/definition';
import { COLORS, isPermanentType } from '../characteristics';
import type { StaticEffect } from './types';
import { checkStaticSubject } from './validate-attach';
import { isOneOf, kindOf } from './validate-base';
import { type AstIssue, checkCondition, issue } from './validate-parts';

/** The static effects D-145 adds. True when `s` is one of them (it was checked here). */
export function checkDinosaursStatic(s: StaticEffect, path: string, out: AstIssue[]): boolean {
  switch (s?.kind) {
    case 'restrictionUnless':
      checkStaticSubject(s.subject, `${path}.subject`, out);
      if (kindOf(s.subject) !== 'this') {
        issue(
          out,
          `${path}.subject`,
          'restrictionUnless is the ability of the permanent itself ("this")',
        );
      }
      if (!Array.isArray(s.restrictions) || s.restrictions.length === 0) {
        issue(
          out,
          `${path}.restrictions`,
          'restrictionUnless names what the permanent can not do: cantAttack, cantBlock',
        );
      } else {
        s.restrictions.forEach((r, i) => {
          if (!isOneOf(r, ['cantAttack', 'cantBlock'])) {
            issue(
              out,
              `${path}.restrictions[${i}]`,
              `restrictionUnless covers cantAttack and cantBlock, not ${String(r)}`,
            );
          }
        });
        if (new Set(s.restrictions).size !== s.restrictions.length) {
          issue(out, `${path}.restrictions`, 'a restriction is named once');
        }
      }
      if (s.defending !== undefined) {
        if (
          s.defending !== true ||
          !Array.isArray(s.restrictions) ||
          s.restrictions.length !== 1 ||
          s.restrictions[0] !== 'cantAttack'
        ) {
          issue(
            out,
            `${path}.defending`,
            'defending is true and only with the one restriction cantAttack (the condition is read for the player attacked)',
          );
        }
      }
      if (s.unless === undefined || s.unless === null) {
        issue(out, `${path}.unless`, 'restrictionUnless needs the condition that lifts it');
      } else {
        checkCondition(s.unless, `${path}.unless`, out);
      }
      return true;
    case 'setColors':
      checkStaticSubject(s.subject, `${path}.subject`, out);
      if (!Array.isArray(s.colors)) {
        issue(out, `${path}.colors`, 'colors must be a list (empty for colorless)');
      } else {
        s.colors.forEach((c, i) => {
          if (!isOneOf(c, COLORS)) issue(out, `${path}.colors[${i}]`, `unknown color ${String(c)}`);
        });
        if (new Set(s.colors).size !== s.colors.length)
          issue(out, `${path}.colors`, 'duplicate color');
      }
      return true;
    case 'loseAllAbilities': {
      // CR 613.8: the subject is what an Aura or Equipment is attached to, with no host type to read, or a group (a filter: no keyword or ability is named, `checkStaticSubject`),
      // matched by types, colors and counters, which no layer 6 effect changes.
      if (kindOf(s.subject) === 'filter') {
        checkStaticSubject(s.subject, `${path}.subject`, out);
      } else if (kindOf(s.subject) !== 'attached') {
        issue(
          out,
          `${path}.subject`,
          'a static loseAllAbilities is about the permanent this Aura or Equipment is attached to, or a group',
        );
      } else if (
        (s.subject as { types?: unknown }).types !== undefined ||
        (s.subject as { supertypes?: unknown }).supertypes !== undefined
      ) {
        issue(
          out,
          `${path}.subject`,
          'loseAllAbilities names no host type: the enchant ability already limits what it is attached to',
        );
      }
      return true;
    }
    case 'cantActivateChosenName':
      // CR 607.2d: reads the name this permanent chose as it entered (`asEntersChoose` of `cardName`, which `chosenIssues` requires); nothing else to say.
      return true;
    default:
      return false;
  }
}

/** Whether the value, at any depth, is an object reference of this kind (`{ kind: <kind> }`). */
function mentionsRef(node: unknown, kind: string): boolean {
  if (node === null || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some((n) => mentionsRef(n, kind));
  const record = node as Record<string, unknown>;
  if (record.kind === kind) return true;
  return Object.values(record).some((v) => mentionsRef(v, kind));
}

/** What the keywords and abilities of this slice need of the face they are printed on (D-145). */
export function checkDinosaursFace(face: CardFace, path: string, out: AstIssue[]): void {
  // CR 607.2a (D-145): "the exiled card" is the card the permanent exiled with a linked ability: Hideaway's, or an `exile` with `linked`.
  const readsLinked = face.abilities.some((a) => mentionsRef(a, 'linkedExile'));
  const exilesLinked = face.abilities.some(
    (a) =>
      (a?.kind === 'keyword' && a.keyword?.kind === 'hideaway') ||
      // Issue 121 (Forger's Foundry): the mana ability's rider exiles the spell it was spent on with the permanent.
      (a?.kind === 'mana' && JSON.stringify(a.spentRider ?? null).includes('"exileLinked":true')) ||
      // Living Lore (CR 607.2a, 614.12): the card exiled as the permanent enters.
      (a?.kind === 'replacement' && a.replacement?.kind === 'asEntersExile') ||
      // Gisa, Glorious Resurrector (CR 607.2a): a `wouldDie` replacement that exiles and says `linkExiled` remembers the cards it exiled.
      (a?.kind === 'replacement' &&
        a.replacement?.kind === 'wouldDie' &&
        a.replacement.linkExiled === true) ||
      ((a?.kind === 'triggered' || a?.kind === 'activated') &&
        (JSON.stringify(a.effect ?? null).includes('"linked":true') ||
          // Urianger Augurelt (CR 607.2a, 406.3): "You may exile it face down": a `lookAtTop` that takes a card into exile face down remembers it, as Hideaway does (`rules/look-take.ts`).
          JSON.stringify(a.effect ?? null).includes('"to":"exileFaceDown"') ||
          // D-230: a token that copies a creature and remembers the cards the effect before it exiled holds the link itself.
          JSON.stringify(a.effect ?? null).includes('"linkExiled":true'))),
  );
  // CR 607.2a, 702.138a (Skyway Robber): the cards an escape cost exiles are exiled with the permanent the spell becomes (`StackData.escapeExiled`).
  // CR 607.2a (Redemptor Dreadnought): and the card an optional additional cost exiles from the graveyard with `linked` (`StackData.escapeExiled` too).
  const escapes =
    (face.alternativeCosts ?? []).some((a) => a?.kind === 'escape') ||
    (face.additionalCosts ?? []).some(
      (c) =>
        (c?.kind === 'exileFromGraveyard' || c?.kind === 'exileAnyFromGraveyard') &&
        c.linked === true,
    );
  if (readsLinked && !exilesLinked && !escapes) {
    issue(
      out,
      `${path}.abilities`,
      'linkedExile reads the cards this permanent exiled with a linked ability: the face needs Hideaway or an exile that says linked',
    );
  }
  checkDividedDamage(face, path, out);
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'keyword' && a.keyword?.kind === 'hideaway') {
      // CR 702.75a: Hideaway is a triggered ability of a permanent entering the battlefield.
      if (!face.types.some((t) => isPermanentType(t))) {
        issue(out, `${path}.abilities[${i}]`, 'hideaway belongs to a permanent card (CR 702.75a)');
      }
    }
  });
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'keyword' && a.keyword?.kind === 'entwine') {
      // CR 702.42a: entwine is a static ability of modal spells: a face whose spell text offers two or more modes.
      if ((face.spell?.modes?.length ?? 0) < 2) {
        issue(
          out,
          `${path}.abilities[${i}]`,
          'entwine belongs to a modal spell with two or more modes (CR 702.42a)',
        );
      }
      return;
    }
    if (a?.kind !== 'keyword' || a.keyword?.kind !== 'escalate') return;
    // CR 702.120a: escalate is a static ability of modal spells: a face whose spell text offers more than one mode.
    const choose = face.spell?.chooseModes;
    const most = Math.max(choose?.max ?? 0, choose?.maxIf?.max ?? 0);
    if (face.spell?.modes === undefined || most < 2) {
      issue(
        out,
        `${path}.abilities[${i}]`,
        'escalate belongs to a modal spell that lets more than one mode be chosen (CR 702.120a)',
      );
    }
  });
}

/** Every node of this kind (`{ kind: <kind> }`) anywhere in the value, in order. */
function nodesOfKind(
  node: unknown,
  kind: string,
  out: Record<string, unknown>[] = [],
): Record<string, unknown>[] {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const n of node) nodesOfKind(n, kind, out);
    return out;
  }
  const record = node as Record<string, unknown>;
  if (record.kind === kind) out.push(record);
  for (const v of Object.values(record)) nodesOfKind(v, kind, out);
  return out;
}

/**
 * CR 601.2d (D-145): a slot with `divide` and the `dealDividedDamage` that deals its damage go together, in the same spell or ability: the
 * damage divided as the spell is cast or the ability is put on the stack (CR 602.2b, 603.3d), to the targets of that slot. A reflexive ability
 * (CR 603.12, Blaster Hulk) is put on the stack as a triggered ability is, so it divides among its own targets, checked on its own. A mode of an ability and a
 * static ability have no division.
 */
const DIVIDING = ['dealDividedDamage', 'preventDividedDamage', 'distributeCounters'] as const;
const dividing = (node: unknown) => DIVIDING.flatMap((kind) => nodesOfKind(node, kind));
/** The dividing effects of this value outside its reflexive abilities, and those reflexive abilities (the outermost ones). */
function splitReflexive(
  node: unknown,
  own: Record<string, unknown>[] = [],
  reflexive: Record<string, unknown>[] = [],
): { own: Record<string, unknown>[]; reflexive: Record<string, unknown>[] } {
  if (node === null || typeof node !== 'object') return { own, reflexive };
  if (Array.isArray(node)) {
    for (const n of node) splitReflexive(n, own, reflexive);
    return { own, reflexive };
  }
  const record = node as Record<string, unknown>;
  if (record.kind === 'reflexive') {
    reflexive.push(record);
    return { own, reflexive };
  }
  // Numa, Joraga Chieftain (CR 603.12, 603.3d): the reflexive ability of a `payAnyAmount` announces its own division as well.
  if (record.kind === 'payAnyAmount' && typeof record.reflexive === 'object') {
    reflexive.push(record.reflexive as Record<string, unknown>);
    return { own, reflexive };
  }
  if ((DIVIDING as readonly unknown[]).includes(record.kind)) own.push(record);
  for (const v of Object.values(record)) splitReflexive(v, own, reflexive);
  return { own, reflexive };
}

function checkDividedDamage(face: CardFace, path: string, out: AstIssue[]): void {
  const spell = face.spell;
  const checkOne = (
    targets: readonly { id: string; divide?: unknown }[] | undefined,
    effect: unknown,
    at: string,
  ): void => {
    const divided = (targets ?? []).filter((t) => t?.divide !== undefined).map((t) => t.id);
    const split = splitReflexive(effect);
    const named = split.own.map((e) => (e.to as { id?: string } | undefined)?.id);
    // CR 603.12, 603.3d: a reflexive ability announces its own division as it goes on the stack.
    for (const r of split.reflexive) {
      checkOne(
        r.targets as readonly { id: string; divide?: unknown }[] | undefined,
        r.effect ?? null,
        at,
      );
    }
    for (const id of named) {
      if (typeof id === 'string' && !divided.includes(id)) {
        issue(
          out,
          at,
          `dealDividedDamage or distributeCounters names the target "${id}", whose slot has no divide`,
        );
      }
    }
    for (const id of divided) {
      if (!named.includes(id)) {
        issue(
          out,
          at,
          `the slot "${id}" divides something but no dealDividedDamage deals it (or distributeCounters puts its counters)`,
        );
      }
    }
  };
  checkOne(spell?.targets, spell?.effect ?? null, `${path}.spell`);
  // CR 601.2d (Abzan Charm): a mode of a spell divides among its own targets, announced as the spell is cast.
  (spell?.modes ?? []).forEach((m, i) => {
    checkOne(m?.targets, m?.effect ?? null, `${path}.spell.modes[${i}]`);
  });
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'triggered' || a?.kind === 'activated') {
      checkOne(a.targets, a.effect ?? null, `${path}.abilities[${i}]`);
    } else if (dividing(a).length > 0) {
      issue(
        out,
        `${path}.abilities[${i}]`,
        'dealDividedDamage and distributeCounters belong to the effect of a spell or of an activated or triggered ability: the division is announced as it goes on the stack',
      );
    }
  });
  const inModes = face.abilities.reduce(
    (n, a) =>
      a?.kind === 'triggered' || a?.kind === 'activated'
        ? n + dividing((a as { modes?: unknown }).modes ?? null).length
        : n,
    0,
  );
  if (inModes > 0) {
    issue(
      out,
      path,
      'dealDividedDamage does not belong to the mode of an ability: the division is announced with the targets',
    );
  }
}
