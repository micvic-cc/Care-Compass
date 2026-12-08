"use client";

import { useState } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { BearCutout } from "@/components/chat-shell/bear-cutout";
import { Composer } from "@/components/chat-shell/composer";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import styles from "@/components/chat-shell/shell.module.css";
import { planPanelId, SidePanel } from "@/components/chat-shell/side-panel";
import { tabLabel, type TabId } from "@/components/chat-shell/tabs";
import { Thread } from "@/components/chat-shell/thread";
import { latestOfKind } from "@/components/chat-shell/thread-items";
import { ComingSoon, TopBar } from "@/components/chat-shell/top-bar";
import { MapCard } from "@/components/chat-cards/map-card";
import { mockMapPayload } from "@/lib/mock-plan";
import { useBearMood } from "@/components/chat-shell/use-bear-mood";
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
  const lastItem = chat.items.at(-1);
  const replied = lastItem?.type === "turn" && lastItem.turn.author !== "you";
  const [bearMood, finishBear] = useBearMood(chat.pending, replied);
  const togglePanel = () => setPanelOpen(!panelOpen);

  const actions: CardActions = {
    onUseOrder: (order) => chat.send(orderMessage(order)),
    onRetrySave: () => chat.send(saveAgainMessage),
    disabled: chat.pending || !online,
  };

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} panelOpen={panelOpen} onTogglePanel={togglePanel} />
      </span>
      <main className={styles.column}>
        <TopBar
          source={chat.source}
          sessionId={chat.sessionId}
          bearMood={bearMood}
          onBearDone={finishBear}
          onOpenSchedule={() => setTab("schedule")}
        />
        <div key={tab} className={styles.view}>
          {tab === "chat" ? (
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
          ) : tab === "map" ? (
            <div className={styles.scroll}>
              <div className={styles.content}>
                <p className={styles.label} style={{ margin: "12px 0 8px" }}>
                  {(latestOfKind(chat.items, "map") ?? { kind: "map" as const, ...mockMapPayload() }).title}
                </p>
                <MapCard
                  component={latestOfKind(chat.items, "map") ?? { kind: "map" as const, ...mockMapPayload() }}
                />
                <div style={{ marginTop: "1.5rem" }}>
                  <p className={styles.label} style={{ marginBottom: "0.5rem" }}>
                    Planned Stops
                  </p>
                  <ul
                    style={{
                      listStyle: "none",
                      padding: 0,
                      margin: 0,
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.75rem",
                    }}
                  >
                    {(latestOfKind(chat.items, "map") ?? { kind: "map" as const, ...mockMapPayload() }).stops.map((stop) => (
                      <li
                        key={stop.rank}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "12px 16px",
                          background: "var(--paper)",
                          borderRadius: "var(--radius-md)",
                          boxShadow: "var(--shadow-rest)",
                          border: "1px solid var(--ink-line)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: "28px",
                              height: "28px",
                              borderRadius: "50%",
                              background: stop.flagged ? "var(--paper)" : "var(--accent)",
                              border: stop.flagged ? "1px dashed var(--ink)" : "1px solid var(--ink)",
                              fontWeight: 600,
                              fontSize: "14px",
                            }}
                          >
                            {stop.rank}
                          </span>
                          <div>
                            <p style={{ margin: 0, fontWeight: 500, fontSize: "var(--step-0)" }}>{stop.label}</p>
                            <p style={{ margin: 0, fontSize: "var(--step--1)", color: "var(--ink-muted)" }}>
                              Tract {stop.tractId}
                            </p>
                          </div>
                        </div>
                        {stop.flagged && (
                          <span style={{ fontSize: "var(--step--1)", color: "var(--ink-muted)", fontStyle: "italic" }}>
                            Auditor flagged
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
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
