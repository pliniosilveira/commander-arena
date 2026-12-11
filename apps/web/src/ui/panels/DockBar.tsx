import { LogDock } from './LogDock';
import { ReportDock } from './ReportDock';
import { SettingsDock } from './SettingsDock';
import { ShortcutsDock } from './ShortcutsDock';

/**
 * The row of buttons at the bottom right of the game screen: Log, Settings, Shortcuts and Report issue.
 * Each opens its dialog above the row, aligned to its right edge.
 */
export function DockBar() {
  return (
    <div className="dock-bar" data-testid="dock-bar">
      <LogDock />
      <SettingsDock />
      <ShortcutsDock />
      <ReportDock />
    </div>
  );
}
