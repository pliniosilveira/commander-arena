/**
 * Builds the `Interaction` for the pending decision, provides it to its children (the board) and
 * draws the action bar plus every decision overlay (SPEC 10 "Action bar", "Decisions").
 */
import type { Action, DecisionId } from '@commander-arena/engine';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { awaitingReply, untappableSources } from '../../store';
import { questionZoneToOpen } from '../board/target-zone';
import { attachDeps, startAndTarget } from '../dnd/attach-flow';
import { type DndPlan, DragProvider, NO_DND } from '../dnd/DragProvider';
import { dragSpec, resolveDrop } from '../dnd/model';
import { InteractionProvider, NO_INTERACTION } from '../interaction';
import { useActions, useApp, useStoreApi } from '../store-context';
import { ActionBar } from './ActionBar';
import './decisions.css';
import { useClaudePlanning } from '../claude-context';
import { ChooserPopover } from './Chooser';
import { waitingText } from './cards-picker';
import { useDockSlot } from './dock-slot';
import { useDecisionKeys } from './keys';
import { objectIndex } from './lookup';
import { buildModel, type Controller } from './model';
import { OpeningWaitDialog } from './OpeningWaitDialog';
import { DockPanel, ModalOverlay } from './Overlays';
import { openingWait } from './opening-wait';
import { useOpponentThinking } from './thinking';
import { initialUi, type UiState, uiFor } from './ui-state';
import { withManaUntap } from './untap-mana';
import { lockedBar, waitingStatus } from './waiting-status';
import { barWhileClosed, ZoneDecisionProvider, ZoneGateProvider } from './zone-decision';

/** Decisions whose overlay shows the engine's refusal itself; the toast would repeat it. */
const INLINE_ERROR = new Set(['payMana', 'assignDamage']);

/**
 * After a mouse click the clicked button gives up focus, so Space keeps meaning "the primary
 * button" instead of pressing the tile again. Keyboard activation (detail 0) keeps its focus.
 */
function dropFocusAfterMouseClick(event: MouseEvent): void {
  if (event.detail === 0 || !(event.target instanceof HTMLElement)) return;
  event.target.closest('button')?.blur();
}

export function DecisionLayer({ children }: { children: ReactNode }) {
  const view = useApp((s) => s.snapshot?.view ?? null);
  const passing = useApp((s) => s.passing);
  const passTurn = useApp((s) => s.yieldTurn !== null);
  const error = useApp((s) => s.error);
  const fullControl = useApp((s) => s.settings.fullControl);
  const undoDepth = useApp((s) => s.snapshot?.undoDepth ?? 0);
  const players = useApp((s) => s.snapshot?.players);
  const manaTaps = useApp((s) => s.manaTaps);
  const options = useApp((s) => s.options);
  // The player's answer is sent and the game has not replied: the bar is locked (`awaitingReply`).
  const awaiting = useApp(awaitingReply);
  const deciding = useApp((s) => s.deciding);
  // The screen before the mulligan of a game started from the menu, until Start game is pressed.
  const [introSeen, setIntroSeen] = useState<unknown>(null);
  const thinking = useOpponentThinking();
  const planning = useClaudePlanning();
  const actions = useActions();
  const store = useStoreApi();
  const layer = useRef<HTMLDivElement>(null);
  const dockSlot = useDockSlot();
  // The layer and the column the dock is drawn in (it is outside the layer in the page).
  useEffect(() => {
    const roots = [layer.current, dockSlot ?? null];
    for (const root of roots) root?.addEventListener('click', dropFocusAfterMouseClick);
    return () => {
      for (const root of roots) root?.removeEventListener('click', dropFocusAfterMouseClick);
    };
  }, [dockSlot]);
  const [stored, setStored] = useState<UiState>(() => initialUi(null));
  // The Zone Picker of a question about one graveyard: open or closed, and "open it again" requests.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerRequest, setPickerRequest] = useState(0);
  // The decision whose trigger order dialog the player closed to look at the board.
  const [orderClosedFor, setOrderClosedFor] = useState<DecisionId | null>(null);

  const pending = view?.pending ?? null;
  const ui = uiFor(stored, pending);

  const update = useCallback(
    (change: (ui: UiState) => UiState) => setStored((prev) => change(uiFor(prev, pending))),
    [pending],
  );
  const act = useCallback((action: Action) => void actions.act(action), [actions]);

  const controller: Controller = {
    act,
    update,
    explain: (message) => actions.fail(message),
    passTurn: () => void actions.passTurn(),
    fullControl,
    openChooser: (object, abilityIndex) => {
      // Point the popover at the clicked tile, falling back to the layer's corner. Where it goes
      // (under the tile, above it, inside the layer) is decided once it is drawn and measured
      // (`usePopoverPlace`, issue 85).
      const box = layer.current?.getBoundingClientRect();
      const tile = document.querySelector(`[data-object-id="${object}"]`)?.getBoundingClientRect();
      const known = tile !== undefined && box !== undefined;
      update((u) => ({
        ...u,
        chooser: {
          object,
          ...(abilityIndex === undefined ? {} : { abilityIndex }),
          left: known ? tile.left - box.left : 40,
          top: known ? tile.top - box.top : 40,
          bottom: known ? tile.bottom - box.top : 40,
        },
      }));
    },
  };

  const builtModel =
    view !== null && pending !== null ? buildModel(view, pending, ui, controller) : null;
  // Confirm waits while the picker is closed: the choice is made with the cards in view.
  const questionZone = view === null ? null : questionZoneToOpen(view);
  const waitsForPicker = builtModel !== null && questionZone !== null && !pickerOpen;
  // The trigger order is a dialog: closed it shows the board, and Confirm waits in the dock until
  // the dialog is open again. Closing belongs to one decision.
  // The scry / surveil / reorder dialog closes the same way.
  const closable = pending?.kind === 'orderTriggers' || pending?.kind === 'arrangeCards';
  const orderClosed = closable && orderClosedFor === pending.id;
  const model =
    builtModel !== null && waitsForPicker
      ? {
          ...builtModel,
          bar: barWhileClosed(builtModel.bar, questionZone.name, () =>
            setPickerRequest((n) => n + 1),
          ),
        }
      : builtModel !== null && closable
        ? {
            ...builtModel,
            bar: orderClosed
              ? barWhileClosed(
                  { ...builtModel.bar, inOverlay: false },
                  pending.kind === 'arrangeCards' ? 'card order' : 'trigger order',
                  () => setOrderClosedFor(null),
                )
              : { ...builtModel.bar, inOverlay: true },
          }
        : builtModel;
  const interactive = model !== null && !passing;
  // While the game has not answered, the bar shows the question just answered with its buttons locked.
  const bar = interactive ? (awaiting ? lockedBar(model.bar) : model.bar) : null;
  const status =
    view === null
      ? null
      : waitingStatus({
          view,
          thinking,
          planning,
          deciding,
          ...(players === undefined ? {} : { players }),
        });
  // A land tapped for mana whose mana is unspent can be clicked to take the tap back (issue 19).
  const interaction = interactive
    ? withManaUntap(
        model.interaction,
        untappableSources(manaTaps, undoDepth, view),
        (id) => void actions.untapMana(id),
      )
    : NO_INTERACTION;
  // Drag and drop is an addition to the click path: a drop runs the same reducers a click does.
  const dnd: DndPlan =
    interactive && view !== null && pending !== null
      ? {
          spec: (id, source) =>
            dragSpec(pending, ui, objectIndex(view), view.viewer, id, source, view.seats.length),
          drop: (id, source, target) => {
            const result = resolveDrop(
              pending,
              ui,
              objectIndex(view),
              view.viewer,
              id,
              source,
              target,
              view.seats.length,
            );
            if (result.kind === 'click') model.interaction.onObject(id);
            else if (result.kind === 'act') act(result.action);
            else if (result.kind === 'attach') {
              // Equip or an Aura: the action, then the engine's target question answered.
              void startAndTarget(attachDeps(store), result.start, result.host);
            } else if (result.kind === 'ui') update(result.change);
          },
        }
      : NO_DND;
  const closeChooser = () => update((u) => ({ ...u, chooser: null }));

  const intro =
    options?.intro === true && introSeen !== options && pending?.kind === 'mulligan'
      ? { onStart: () => setIntroSeen(options) }
      : null;
  useDecisionKeys({
    bar: intro === null ? bar : null,
    chooserOpen: ui.chooser !== null,
    canUndo: undoDepth > 0 && !passing,
    passTurnActive: passTurn,
    cancelPassTurn: () => actions.cancelPassTurn(),
    undo: () => void actions.undo(),
    closeChooser,
    toggleFullControl: () => actions.setSettings({ fullControl: !fullControl }),
  });

  const overlayProps =
    interactive && view !== null && pending !== null
      ? {
          view,
          pending,
          ui,
          // A dialog's buttons lock as the bar's do while the answer is in flight, and the dialog says
          // who the game waits for at once (the bar's line waits `THINKING_DELAY_MS`, but a dialog
          // that stays up with nothing new looks like a click that was lost).
          model: awaiting ? { ...model, bar: lockedBar(model.bar) } : model,
          update,
          act,
          error,
          intro,
          orderDialog: { closed: orderClosed, close: () => setOrderClosedFor(pending.id) },
          waiting: awaiting
            ? {
                status:
                  waitingStatus({
                    view,
                    thinking: true,
                    planning,
                    deciding,
                    ...(players === undefined ? {} : { players }),
                  }) ?? 'Waiting for the game',
                planning,
              }
            : null,
        }
      : null;
  // The mulligans of the others, at a table of people: the opening hand is shown while the game waits for them.
  const opening = view === null ? null : openingWait(view, players);
  const showToast = error !== null && !(pending !== null && INLINE_ERROR.has(pending.kind));

  const dock =
    view === null || view.result !== null || model?.bar.inOverlay === true ? null : (
      <div className="dec-dock">
        {overlayProps === null ? null : <DockPanel {...overlayProps} />}
        <ActionBar
          bar={bar}
          waiting={view === null ? null : waitingText(view)}
          passing={passing && pending !== null}
          status={status}
          planning={planning}
          awaiting={awaiting && bar !== null}
          passTurn={passTurn}
          onCancelPassTurn={() => actions.cancelPassTurn()}
          onSeize={() => actions.seize()}
        />
      </div>
    );

  // The Zone Picker (a graveyard or a library opened for a choice) shows the prompt, the count and
  // the buttons of the bar itself, with the card that asks.
  const zoneDecision =
    interactive &&
    builtModel !== null &&
    !builtModel.bar.inOverlay &&
    (pending?.kind === 'targets' || pending?.kind === 'chooseCards')
      ? { bar: builtModel.bar, source: pending.source }
      : null;

  return (
    <div className="decision-layer" ref={layer}>
      <InteractionProvider value={interaction}>
        <ZoneDecisionProvider value={zoneDecision}>
          <ZoneGateProvider
            value={{
              open: pickerOpen,
              setOpen: setPickerOpen,
              request: pickerRequest,
              ask: () => setPickerRequest((n) => n + 1),
            }}
          >
            <DragProvider plan={dnd}>{children}</DragProvider>
            {/* Inside the gate: the dock's "Open graveyard" button of a targets question asks the board to open it. */}
            {dockSlot === undefined
              ? dock
              : dockSlot === null || dock === null
                ? null
                : createPortal(dock, dockSlot)}
          </ZoneGateProvider>
        </ZoneDecisionProvider>
      </InteractionProvider>
      {overlayProps === null ? null : <ModalOverlay {...overlayProps} />}
      {view === null || opening === null ? null : <OpeningWaitDialog view={view} wait={opening} />}
      {showToast ? (
        <div className="dec-toast" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="dec-toast-close"
            aria-label="Dismiss message"
            onClick={() => actions.clearError()}
          >
            ×
          </button>
        </div>
      ) : null}
      {overlayProps !== null && pending !== null ? (
        <ChooserPopover
          pending={pending}
          ui={ui}
          act={act}
          update={update}
          close={closeChooser}
          index={objectIndex(overlayProps.view)}
        />
      ) : null}
    </div>
  );
}
