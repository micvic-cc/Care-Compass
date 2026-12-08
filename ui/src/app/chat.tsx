"use client";

import { useState } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { BearCutout } from "@/components/chat-shell/bear-cutout";
import { Composer } from "@/components/chat-shell/composer";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import styles from "@/components/chat-shell/shell.module.css";
import { planPanelId, SidePanel } from "@/components/chat-shell/side-panel";
import type { TabId } from "@/components/chat-shell/tabs";
import { Thread } from "@/components/chat-shell/thread";
import { latestOfKind } from "@/components/chat-shell/thread-items";
import { TopBar } from "@/components/chat-shell/top-bar";
import { useBearMood } from "@/components/chat-shell/use-bear-mood";
import { useChatSession } from "@/components/chat-shell/use-chat-session";
import { useMotionReady } from "@/components/chat-shell/use-motion-ready";
import { useOnline } from "@/components/chat-shell/use-online";
import { usePanelOpen } from "@/components/chat-shell/use-panel-open";
import type { DrawerTab } from "@/components/map-workspace/agent-drawer";
import { MapWorkspace } from "@/components/map-workspace/map-workspace";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

function drawerTabForNav(tab: TabId): DrawerTab | null {
  if (tab === "check" || tab === "schedule") return "plan";
  if (tab === "flyers") return "flyer";
  return null;
}

export function Chat() {
  const online = useOnline();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [tab, setTab] = useState<TabId>("map");
  const chat = useChatSession(online);
  const motionReady = useMotionReady();
  const lastItem = chat.items.at(-1);
  const replied = lastItem?.type === "turn" && lastItem.turn.author !== "you";
  const [bearMood, finishBear] = useBearMood(chat.pending, replied);
  const togglePanel = () => setPanelOpen(!panelOpen);

  const actions: CardActions = {
    onUseOrder: (order) => chat.send(orderMessage(order)),
    onRetrySave: () => chat.send(saveAgainMessage),
    disabled: chat.pending || !online,
  };

  const isMapView = tab !== "chat";

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} panelOpen={panelOpen} onTogglePanel={togglePanel} />
      </span>
      <main className={styles.column}>
        {!isMapView && (
          <TopBar
            source={chat.source}
            sessionId={chat.sessionId}
            bearMood={bearMood}
            onBearDone={finishBear}
            onOpenSchedule={() => setTab("schedule")}
          />
        )}
        <div key={tab} className={styles.view}>
          {!isMapView ? (
            <>
              <BearCutout
                mood={bearMood}
                onBearDone={finishBear}
                panelOpen={panelOpen}
                panelId={planPanelId}
                onTogglePanel={togglePanel}
              />
              <div className={`${styles.scroll} ${styles.fadeAll}`} data-thread-scroll>
                <div className={`${styles.content} ${chat.items.length === 0 ? styles.contentFull : ""}`}>
                  <Thread
                    items={chat.items}
                    pending={chat.pending}
                    actions={actions}
                    onRetry={chat.retry}
                    onRevealed={chat.markRevealed}
                    onSuggest={chat.submitMessage}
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
            <MapWorkspace requestedDrawerTab={drawerTabForNav(tab)} />
          )}
        </div>
      </main>
      <SidePanel
        open={!isMapView && panelOpen}
        ranking={latestOfKind(chat.items, "ranking")}
        schedule={latestOfKind(chat.items, "schedule")}
        pending={chat.pending}
        bearMood={bearMood}
        canClear={chat.items.length > 0 && !chat.pending}
        onBearDone={finishBear}
        onClear={chat.clearChat}
        onClose={() => setPanelOpen(false)}
      />
      <BottomNav tab={tab} onTab={setTab} />
    </div>
  );
}
