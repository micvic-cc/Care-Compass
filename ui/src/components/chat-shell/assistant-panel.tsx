"use client";

import type { ReactNode } from "react";
import { CloseIcon } from "@/components/icons/icons";
import styles from "./assistant-panel.module.css";
import { TopBear } from "./top-bear";
import type { BearMood } from "./use-bear-mood";

export type PanelTab = "chat" | "plan" | "workflow";

export const assistantPanelId = "assistant-panel";

const tabLabels: Record<PanelTab, string> = {
  chat: "Chat",
  plan: "Plan",
  workflow: "Workflow",
};

type AssistantPanelProps = {
  open: boolean;
  closable: boolean;
  tabs: readonly PanelTab[];
  activeTab: PanelTab;
  bearName: string;
  bearMood: BearMood;
  status: string;
  views: Partial<Record<PanelTab, ReactNode>>;
  footer?: ReactNode;
  onTabChange: (tab: PanelTab) => void;
  onBearDone: () => void;
  onClose: () => void;
};

/**
 * The right-hand panel: the bear and its name on top, then tabs for the
 * chat, the plan and the agents' workflow. A side column on desktop and a
 * bottom sheet on a phone.
 */
export function AssistantPanel({
  open,
  closable,
  tabs,
  activeTab,
  bearName,
  bearMood,
  status,
  views,
  footer,
  onTabChange,
  onBearDone,
  onClose,
}: AssistantPanelProps) {
  const shownTab = tabs.includes(activeTab) ? activeTab : tabs[0];
  return (
    <>
      {open && closable && <div className={styles.mobileBackdrop} aria-hidden="true" onClick={onClose} />}
      <div className={open ? `${styles.slot} ${styles.slotOpen}` : styles.slot} inert={!open}>
        <aside id={assistantPanelId} className={styles.panel} aria-label={`${bearName} panel`}>
          <div className={styles.sheetHandleRow} aria-hidden="true">
            <span className={styles.sheetHandle} />
          </div>
          <header className={styles.header}>
            {closable && (
              <button type="button" className={styles.close} aria-label="Close panel" onClick={onClose}>
                <CloseIcon size={18} />
              </button>
            )}
            <TopBear mood={open ? bearMood : "idle"} restSize={56} activeSize={64} onDone={onBearDone} />
            <p className={styles.name}>{bearName}</p>
            <p className={styles.status}>{status}</p>
          </header>
          <nav className={styles.tabBar} aria-label="Panel sections">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                className={tab === shownTab ? styles.tabBtnActive : styles.tabBtn}
                aria-current={tab === shownTab ? "true" : undefined}
                onClick={() => onTabChange(tab)}
              >
                {tabLabels[tab]}
              </button>
            ))}
          </nav>
          <div className={shownTab === "chat" ? styles.chatBody : styles.body}>{views[shownTab]}</div>
          {footer && <footer className={styles.footer}>{footer}</footer>}
        </aside>
      </div>
    </>
  );
}
