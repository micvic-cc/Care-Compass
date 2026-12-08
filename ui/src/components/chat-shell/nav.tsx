"use client";

import type { CSSProperties } from "react";
import { PanelIcon } from "@/components/icons/icons";
import styles from "./nav.module.css";
import { railTabs, type TabId } from "./tabs";

type TabNavProps = {
  tab: TabId;
  onTab: (tab: TabId) => void;
};

type NavRailProps = TabNavProps & {
  panelOpen: boolean;
  onTogglePanel: () => void;
};

/**
 * The desktop rail. One circle sits behind the selected tab and glides to
 * the new tab, so the selection moves instead of jumping.
 */
export function NavRail({ tab, onTab, panelOpen, onTogglePanel }: NavRailProps) {
  const selectedIndex = railTabs.findIndex(({ id }) => id === tab);
  return (
    <nav className={styles.rail} aria-label="Main" style={{ "--tab-index": selectedIndex } as CSSProperties}>
      {selectedIndex >= 0 && <span className={styles.railIndicator} aria-hidden="true" />}
      {railTabs.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={id === tab ? styles.railItemSelected : styles.railItem}
          aria-label={label}
          aria-current={id === tab ? "page" : undefined}
          onClick={() => onTab(id)}
        >
          <Icon />
        </button>
      ))}
      <button
        type="button"
        className={`${styles.railItem} ${styles.panelToggle}`}
        aria-label={panelOpen ? "Close plan panel" : "Open plan panel"}
        aria-pressed={panelOpen}
        onClick={onTogglePanel}
      >
        <PanelIcon />
      </button>
    </nav>
  );
}

/**
 * The mobile tab bar: icons only, with a circle behind the selected tab.
 * The circle glides to the new tab, unless the user asks for reduced
 * motion.
 */
export function BottomNav({ tab, onTab }: TabNavProps) {
  const selectedIndex = railTabs.findIndex(({ id }) => id === tab);
  return (
    <nav className={styles.bottom} aria-label="Main">
      <div
        className={styles.bar}
        style={{ "--tab-index": selectedIndex, "--tab-count": railTabs.length } as CSSProperties}
      >
        {selectedIndex >= 0 && (
          <span className={styles.indicatorTrack} aria-hidden="true">
            <span className={styles.indicator} />
          </span>
        )}
        {railTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={id === tab ? styles.barItemSelected : styles.barItem}
            aria-label={label}
            aria-current={id === tab ? "page" : undefined}
            onClick={() => onTab(id)}
          >
            <Icon />
          </button>
        ))}
      </div>
    </nav>
  );
}
