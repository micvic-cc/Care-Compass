"use client";

import { useState } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { BearCutout } from "@/components/chat-shell/bear-cutout";
import { Composer } from "@/components/chat-shell/composer";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import styles from "@/components/chat-shell/shell.module.css";
import { SidePanel } from "@/components/chat-shell/side-panel";
import { tabLabel, type TabId } from "@/components/chat-shell/tabs";
import { Thread } from "@/components/chat-shell/thread";
import { latestOfKind } from "@/components/chat-shell/thread-items";
import { ComingSoon, TopBar } from "@/components/chat-shell/top-bar";
import { useChatSession } from "@/components/chat-shell/use-chat-session";
import { useMotionReady } from "@/components/chat-shell/use-motion-ready";
import { useOnline } from "@/components/chat-shell/use-online";
import { usePanelOpen } from "@/components/chat-shell/use-panel-open";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

export function Chat() {
  const online = useOnline();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [tab, setTab] = useState<TabId>("chat");
  const chat = useChatSession(online);
  const motionReady = useMotionReady();

  const actions: CardActions = {
    onUseOrder: (order) => chat.send(orderMessage(order)),
    onRetrySave: () => chat.send(saveAgainMessage),
    disabled: chat.pending || !online,
  };

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} panelOpen={panelOpen} onTogglePanel={() => setPanelOpen(!panelOpen)} />
      </span>
      <main className={styles.column}>
        <TopBar
          source={chat.source}
          sessionId={chat.sessionId}
          onOpenSchedule={() => setTab("schedule")}
        />
        <div key={tab} className={styles.view}>
          {tab === "chat" ? (
            <>
              <BearCutout hidden={panelOpen} />
              <div className={`${styles.scroll} ${panelOpen ? styles.fadePhone : styles.fadeAll}`} data-thread-scroll>
                <div className={`${styles.content} ${chat.items.length === 0 ? styles.contentFull : ""}`}>
                  <Thread
                    items={chat.items}
                    pending={chat.pending}
                    actions={actions}
                    onRetry={chat.retry}
                    onRevealed={chat.markRevealed}
                  />
                </div>
              </div>
              <Composer
                draft={chat.draft}
                error={chat.composerError}
                online={online}
                pending={chat.pending}
                onChange={chat.changeDraft}
                onSubmit={chat.submitDraft}
              />
            </>
          ) : (
            <div className={styles.scroll}>
              <ComingSoon label={tabLabel(tab)} />
            </div>
          )}
        </div>
      </main>
      <SidePanel
        open={panelOpen}
        ranking={latestOfKind(chat.items, "ranking")}
        schedule={latestOfKind(chat.items, "schedule")}
        pending={chat.pending}
        onClose={() => setPanelOpen(false)}
      />
      <BottomNav tab={tab} onTab={setTab} />
    </div>
  );
}
