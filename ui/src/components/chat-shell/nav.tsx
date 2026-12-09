"use client";

import type { CSSProperties } from "react";
import { GearIcon } from "@/components/icons/icons";
import styles from "./nav.module.css";
import { tabs, type TabId } from "./tabs";

type TabNavProps = {
  tab: TabId;
  onTab: (tab: TabId) => void;
};

type NavRailProps = TabNavProps & {
  onOpenSettings: () => void;
};

/**
 * The desktop rail. One circle sits behind the selected tab and glides to
 * the new tab, so the selection moves instead of jumping.
 */
export function NavRail({ tab, onTab, onOpenSettings }: NavRailProps) {
  const selectedIndex = tabs.findIndex(({ id }) => id === tab);
  return (
    <nav className={styles.rail} aria-label="Main" style={{ "--tab-index": selectedIndex } as CSSProperties}>
      {selectedIndex >= 0 && <span className={styles.railIndicator} aria-hidden="true" />}
      {tabs.map(({ id, label, Icon }) => (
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
        className={`${styles.railItem} ${styles.settingsButton}`}
        aria-label="Settings"
        onClick={onOpenSettings}
      >
        <GearIcon />
      </button>
    </nav>
  );
}

/**
 * The mobile tab bar: icons only, with a circle behind the selected tab,
 * and the settings gear last.
 * The circle glides to the new tab, unless the user asks for reduced
 * motion.
 */
export function BottomNav({ tab, onTab, onOpenSettings }: NavRailProps) {
  const selectedIndex = tabs.findIndex(({ id }) => id === tab);
  return (
    <nav className={styles.bottom} aria-label="Main">
      <div
        className={styles.bar}
        style={{ "--tab-index": selectedIndex, "--tab-count": tabs.length + 1 } as CSSProperties}
      >
        {selectedIndex >= 0 && (
          <span className={styles.indicatorTrack} aria-hidden="true">
            <span className={styles.indicator} />
          </span>
        )}
        {tabs.map(({ id, label, Icon }) => (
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
        <button type="button" className={styles.barItem} aria-label="Settings" onClick={onOpenSettings}>
          <GearIcon />
        </button>
      </div>
    </nav>
  );
}
