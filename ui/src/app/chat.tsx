"use client";

import { useState } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { Composer } from "@/components/chat-shell/composer";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import styles from "@/components/chat-shell/shell.module.css";
import { SidePanel } from "@/components/chat-shell/side-panel";
import { tabLabel, type TabId } from "@/components/chat-shell/tabs";
import { Thread } from "@/components/chat-shell/thread";
import { latestOfKind } from "@/components/chat-shell/thread-items";
import { ComingSoon, TopBar } from "@/components/chat-shell/top-bar";
import { useChatSession } from "@/components/chat-shell/use-chat-session";
import { useOnline } from "@/components/chat-shell/use-online";
import { usePanelOpen } from "@/components/chat-shell/use-panel-open";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

export function Chat() {
  const online = useOnline();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [tab, setTab] = useState<TabId>("chat");
  const chat = useChatSession(online);

  const actions: CardActions = {
    onUseOrder: (order) => chat.send(orderMessage(order)),
    onRetrySave: () => chat.send(saveAgainMessage),
    disabled: chat.pending || !online,
  };

  return (
    <div className={styles.shell}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} panelOpen={panelOpen} onTogglePanel={() => setPanelOpen(!panelOpen)} />
      </span>
      <main className={styles.column}>
        <TopBar
          source={chat.source}
          sessionId={chat.sessionId}
          onNewPlan={chat.startOver}
          onOpenSchedule={() => setTab("schedule")}
        />
        {tab === "chat" ? (
          <>
            <div className={styles.scroll}>
              <div className={`${styles.content} ${chat.items.length === 0 ? styles.contentFull : ""}`}>
                <Thread
                  items={chat.items}
                  pending={chat.pending}
                  panelOpen={panelOpen}
                  actions={actions}
                  onRetry={chat.retry}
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
      </main>
      {panelOpen && (
        <SidePanel
          ranking={latestOfKind(chat.items, "ranking")}
          schedule={latestOfKind(chat.items, "schedule")}
          pending={chat.pending}
          onClose={() => setPanelOpen(false)}
        />
      )}
      <BottomNav tab={tab} onTab={setTab} />
    </div>
  );
}
