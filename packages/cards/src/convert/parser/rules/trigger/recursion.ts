/**
 * Trigger rules of stage P30 (D-135, D-136): how a permanent entered and where it went when it left. "~ enters untapped"
 * (CR 603.6a) and "~ dies or is put into exile from the battlefield" (CR 700.4, 603.6c, 603.10a). Each says what the text says;
 * what the engine can run is the lowering's business.
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun, objectSubject, permanentOrAttachedSubject, triggerSubject } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/** The words that leave `~` and the like: the subjects a permanent that left can be said of. */
const ATTACHABLE_LEADING = ['~', 'another', 'a', 'an', 'equipped', 'enchanted'];

/**
 * `trigger.enters-state`: "~ enters untapped", "~ enters tapped", "another creature you control enters untapped" (CR 603.6a: a
 * permanent entering the battlefield; CR 614.1c: a replacement effect may make it enter tapped, so how it entered is what it is
 * as the event is noticed). The state the permanent entered in, not one it was put in later. The engine's `entersBattlefield` with
 * `tapped`. "A land you control enters" with no state is `trigger.landfall`'s.
 */
export const TRIGGER_ENTERS_STATE = defineRule<IrTrigger>({
  id: 'trigger.enters-state',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: [
    'CR 603.6a (Handling Triggered Abilities)',
    'CR 614.1c (Replacement Effects)',
    'CR 110.5b (Permanents)',
  ],
  examples: [
    '~ enters untapped',
    '~ enters the battlefield untapped',
    '~ enters tapped',
    'another creature you control enters untapped',
    'a creature enters tapped',
    // Tiller Engine (CR 603.6a, 614.1c): a land you control that entered tapped.
    'a land you control enters tapped',
    'a land you control enters untapped',
  ],
  rejects: [
    '~ enters',
    '~ enters the battlefield',
    '~ enters untapped or attacks',
    '~ enter untapped',
    '~ enters untap',
    '~ enters tapped and attacking',
    'a land enters under your control tapped',
    '~ dies untapped',
    '~ enters the battlefield tapped and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject('trigger.enters-state'),
      pattern(new RegExp(` enters(?: the battlefield)? (untapped|tapped)${NOT_IN_WORD}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, words] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'enters',
        subject,
        entersTapped: (words[1] ?? '').toLowerCase() === 'tapped',
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.enters-state',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.leaves-to`: "~ dies or is put into exile from the battlefield", "~ is put into exile from the battlefield" (CR 700.4: "dies"
 * means put into a graveyard from the battlefield; CR 603.6c: leaves-the-battlefield abilities trigger when a permanent goes to another
 * zone; CR 603.10a: they look back in time). The zones it went to are what the text names: a graveyard and exile, or exile alone. The
 * engine's `leavesBattlefield` with `to`. "Dies" alone is `trigger.dies`.
 */
export const TRIGGER_LEAVES_TO = defineRule<IrTrigger>({
  id: 'trigger.leaves-to',
  family: 'trigger',
  leading: ATTACHABLE_LEADING,
  cites: [
    'CR 700.4 (General)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 406.1 (Exile)',
  ],
  examples: [
    '~ dies or is put into exile from the battlefield',
    '~ is put into exile from the battlefield',
    'another creature you control dies or is put into exile from the battlefield',
    'a creature dies or is put into exile from the battlefield',
    'equipped creature dies or is put into exile from the battlefield',
    // Athreos, Shroud-Veiled: a creature (never `~`) "dies or is put into exile" is the battlefield, as a creature is a permanent there.
    'a creature with a coin counter on it dies or is put into exile',
    'another creature you control dies or is put into exile',
    // Kaya's Ghostform (CR 303.4, 603.6c, 603.10a): the permanent an Aura enchants is on the battlefield.
    'enchanted permanent dies or is put into exile',
    'enchanted creature dies or is put into exile',
    // Reyhan, Last of the Abzan (CR 903.9): the commander's trip to the command zone.
    'a creature you control dies or is put into the command zone',
    // Shard of the Void Dragon (CR 700.4): "is put into a graveyard from the battlefield" is "dies", said of any permanent.
    'an artifact is put into a graveyard from the battlefield or is put into exile from the battlefield',
    '~ is put into a graveyard from the battlefield or is put into exile from the battlefield',
    // Soulherder (CR 603.6c, 406.1): whoever exiles it, a creature leaving the battlefield for exile.
    'a creature is exiled from the battlefield',
    'another creature you control is exiled from the battlefield',
  ],
  rejects: [
    'a creature is exiled',
    'a creature is exiled from a graveyard',
    '~ dies',
    '~ is put into exile',
    '~ dies or is put into exile',
    'a creature is put into exile',
    'equipped creature dies or is put into exile',
    'enchanted permanent dies or is put into exile or attacks',
    '~ dies or is put into exile from the battlefield or attacks',
    '~ dies or is put into your graveyard from the battlefield',
    '~ die or is put into exile from the battlefield',
    '~ is put into a graveyard or exile from the battlefield',
    '~ leaves the battlefield',
    '~ is put into exile from a graveyard',
    'a creature you control dies or is put into the command zone from the battlefield or attacks',
    'a creature you control dies or is put into a command zone',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentOrAttachedSubject('trigger.leaves-to'),
      choice<readonly ('graveyard' | 'exile' | 'command')[]>(
        map(pattern(new RegExp(` dies or is put into exile${NOT_IN_WORD}(?! from)`, 'iu')), () => [
          'graveyard',
          'exile',
        ]),
        map(
          pattern(
            new RegExp(` dies or is put into exile from the battlefield${NOT_IN_WORD}`, 'iu'),
          ),
          () => ['graveyard', 'exile'],
        ),
        map(
          pattern(
            new RegExp(
              ` is put into a graveyard from the battlefield or is put into exile from the battlefield${NOT_IN_WORD}`,
              'iu',
            ),
          ),
          () => ['graveyard', 'exile'],
        ),
        map(
          pattern(new RegExp(` is put into exile from the battlefield${NOT_IN_WORD}`, 'iu')),
          () => ['exile'],
        ),
        // Reyhan (CR 903.9, 700.4): a commander may go to the command zone in place of the zone it would have gone to, so "dies or is put into the command zone" is the two.
        map(
          pattern(new RegExp(` dies or is put into the command zone${NOT_IN_WORD}`, 'iu')),
          () => ['graveyard', 'command'],
        ),
        // Soulherder: "a creature is exiled from the battlefield" says the same.
        map(pattern(new RegExp(` is exiled from the battlefield${NOT_IN_WORD}`, 'iu')), () => [
          'exile',
        ]),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, to] = r.value;
    // The bare "dies or is put into exile" is for a creature in the open ("a creature", "another creature you control") or the permanent an Aura
    // enchants (Kaya's Ghostform: an enchanted permanent is on the battlefield, CR 303.4, so its trip to exile is from there), not `~` or the equipped creature.
    if (
      r.value[1].length === 2 &&
      /dies or is put into exile$/iu.test(ctx.text.slice(pos, r.pos)) &&
      (subject.det === 'self' || subject.det === 'equipped')
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'leavesBattlefield',
        subject,
        to: [...to],
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.leaves-to',
      },
      pos: r.pos,
    };
  },
});

export const TRIGGER_DIES_OWN_GRAVEYARD = defineRule<IrTrigger>({
  id: 'trigger.dies-own-graveyard',
  family: 'trigger',
  leading: ['~', 'another', 'a', 'an'],
  cites: ['CR 700.4 (General)', 'CR 603.10a (Handling Triggered Abilities)'],
  examples: [
    'another creature is put into your graveyard from the battlefield',
    '~ is put into your graveyard from the battlefield',
  ],
  rejects: ['another creature is put into your graveyard from anywhere'],
  parse: (ctx, pos) => {
    const r = sequence(
      triggerSubject('trigger.dies-own-graveyard'),
      pattern(/ is put into your graveyard from the battlefield(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      pos: r.pos,
      value: {
        kind: 'trigger',
        event: 'dies',
        subject: r.value[0],
        by: 'you',
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.dies-own-graveyard',
      },
    };
  },
});

/**
 * `trigger.enchanted-creature-dies`: "an enchanted creature dies" (CR 700.4, 603.10a, 303.4: a creature with at least one Aura attached to it, whoever controls the creature or
 * the Aura; D-654, Hateful Eidolon): the creature as it was as it died. The engine's `dies` of a creature filter with `enchanted`. Not read: "enchanted creature dies" (the
 * creature an Aura is attached to), "another enchanted creature", "an enchanted creature you control", "enchanted creatures", another verb.
 */
export const TRIGGER_ENCHANTED_CREATURE_DIES = defineRule<IrTrigger>({
  id: 'trigger.enchanted-creature-dies',
  family: 'trigger',
  leading: ['an'],
  cites: ['CR 700.4 (General)', 'CR 603.10a (Handling Triggered Abilities)', 'CR 303.4 (Auras)'],
  examples: ['an enchanted creature dies'],
  rejects: [
    'enchanted creature dies',
    'another enchanted creature dies',
    'an enchanted creature you control dies',
    'an enchanted creatures dies',
    'an enchanted creature die',
    'an enchanted creature dies or',
    'a enchanted creature dies',
    'an enchanted creature is put into a graveyard',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/an enchanted creature dies(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'dies',
        subject: makeNoun('trigger.enchanted-creature-dies', span, 'a', {
          types: ['creature'],
          enchanted: true,
          raw: r.value[0],
        }),
        args: {},
        span,
        rule: 'trigger.enchanted-creature-dies',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.self-or-other-leaves-to`: "~ or another nontoken artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield" (Psychomancer;
 * CR 700.4, 603.2c, 603.6c, 603.10a): one ability that triggers for the permanent itself and for any other permanent of a kind going to a graveyard or exile, each an engine ability of
 * its own with the same body, as for `trigger.or-subjects`: "another" excludes this permanent, so one event never triggers both. Not read: a second subject without "another", a third
 * clause, "dies or is put into exile" (that is `trigger.leaves-to` of one subject).
 */
export const TRIGGER_SELF_OR_OTHER_LEAVES_TO = defineRule<IrTrigger>({
  id: 'trigger.self-or-other-leaves-to',
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 700.4 (General)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    '~ or another nontoken artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield',
    '~ or another artifact is put into a graveyard from the battlefield or is put into exile from the battlefield',
  ],
  rejects: [
    '~ or another nontoken artifact you control is put into a graveyard from the battlefield',
    '~ or an artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield',
    '~ is put into a graveyard from the battlefield or is put into exile from the battlefield',
    '~ or another artifact you control is put into exile from the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('~')),
      literal(' or '),
      // "another" must follow: a second subject without it is read by `trigger.or-subjects` (and a failure is reported there).
      pattern(/(?=another )/iu),
      objectSubject('trigger.self-or-other-leaves-to'),
      pattern(
        new RegExp(
          ` is put into a graveyard from the battlefield or is put into exile from the battlefield${NOT_IN_WORD}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self, , , other] = r.value;
    if (!other.other) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const of = (subject: IrNoun): IrTrigger => ({
      kind: 'trigger',
      event: 'leavesBattlefield',
      subject,
      to: ['graveyard', 'exile'],
      args: {},
      span,
      rule: 'trigger.self-or-other-leaves-to',
    });
    return {
      ok: true,
      value: {
        ...of(makeNoun('trigger.self-or-other-leaves-to', self.span, 'self', { raw: '~' })),
        alternatives: [of(other)],
      },
      pos: r.pos,
    };
  },
});

export const RECURSION_TRIGGER_RULES = [
  TRIGGER_ENCHANTED_CREATURE_DIES,
  TRIGGER_DIES_OWN_GRAVEYARD,
  TRIGGER_LEAVES_TO,
  TRIGGER_ENTERS_STATE,
];
