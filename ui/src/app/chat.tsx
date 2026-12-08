"use client";

import { useCallback, useState } from "react";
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
import { AuditScreen } from "@/components/map-workspace/audit-screen";
import { FlyerScreen } from "@/components/map-workspace/flyer-screen";
import { MapWorkspace } from "@/components/map-workspace/map-workspace";
import { ScheduleScreen } from "@/components/map-workspace/schedule-screen";
import { useClinicWorkspace } from "@/components/map-workspace/use-clinic-workspace";
import type { ChatTurn, MapComponent, RankingComponent } from "@/lib/chat-types";
import type { CountyKey, PlanStop } from "@/lib/map-types";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

export function Chat() {
  const online = useOnline();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [tab, setTab] = useState<TabId>("map");
  const ws = useClinicWorkspace();

  const handleChatReplyTurns = useCallback(
    (turns: ChatTurn[], activeCounty: CountyKey) => {
      if (activeCounty !== ws.county) {
        ws.switchCounty(activeCounty);
      }
      let mapComp: MapComponent | undefined;
      let rankComp: RankingComponent | undefined;
      for (const turn of turns) {
        for (const comp of turn.components) {
          if (comp.kind === "map") mapComp = comp;
          if (comp.kind === "ranking") rankComp = comp;
        }
      }
      if (mapComp && mapComp.stops.length > 0) {
        const syncedStops: PlanStop[] = mapComp.stops.slice(0, 4).map((stop, idx) => {
          const detail = rankComp?.items[idx]?.detail ?? `${stop.label} selected for Day ${stop.rank}.`;
          return {
            saturday: stop.rank,
            tract_geoid: stop.tractId,
            reason: `${stop.label}: ${detail}`,
            resolution: "tract",
          };
        });
        ws.syncPlanFromChat(syncedStops, activeCounty);
      }
    },
    [ws],
  );

  const chat = useChatSession(online, ws.county, handleChatReplyTurns);
  const motionReady = useMotionReady();
  const lastItem = chat.items.at(-1);
  const replied = lastItem?.type === "turn" && lastItem.turn.author !== "you";
  const [bearMood, finishBear] = useBearMood(chat.pending, replied);
  const togglePanel = () => setPanelOpen(!panelOpen);

  function handleCountySwitch(next: CountyKey) {
    if (next === ws.county) return;
    ws.switchCounty(next);
    chat.clearChat();
  }

  function inspectStopOnMap(geoid?: string) {
    setTab("map");
    if (geoid) {
      ws.focusStop(geoid);
    }
  }

  const actions: CardActions = {
    onUseOrder: (order) => {
      ws.applyDayOrder(order);
      chat.send(orderMessage(order));
    },
    onRetrySave: () => chat.send(saveAgainMessage),
    mapData: ws.mapData,
    onOpenMap: inspectStopOnMap,
    onOpenSchedule: () => setTab("schedule"),
    onOpenFlyers: () => setTab("flyers"),
    disabled: chat.pending || !online,
  };

  // Share the county switcher callback so switching on any screen also resets Chat cleanly
  const syncedWs = {
    ...ws,
    switchCounty: handleCountySwitch,
  };

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} panelOpen={panelOpen} onTogglePanel={togglePanel} />
      </span>
      <main className={styles.column}>
        {tab === "chat" && (
          <TopBar
            source={chat.source}
            sessionId={chat.sessionId}
            county={ws.county}
            onCountyChange={handleCountySwitch}
            bearMood={bearMood}
            onBearDone={finishBear}
            onOpenSchedule={() => setTab("schedule")}
          />
        )}
        <div key={tab} className={styles.view}>
          {tab === "chat" && (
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
                    county={ws.county}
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
          )}

          {tab === "map" && <MapWorkspace ws={syncedWs} />}

          {tab === "schedule" && (
            <ScheduleScreen
              ws={syncedWs}
              onInspectOnMap={inspectStopOnMap}
              onOpenAudit={() => setTab("check")}
              onOpenFlyers={() => setTab("flyers")}
            />
          )}

          {tab === "check" && (
            <AuditScreen
              ws={syncedWs}
              onInspectOnMap={inspectStopOnMap}
              onOpenSchedule={() => setTab("schedule")}
            />
          )}

          {tab === "flyers" && (
            <FlyerScreen ws={syncedWs} onOpenSchedule={() => setTab("schedule")} />
          )}
        </div>
      </main>
      <SidePanel
        open={tab === "chat" && panelOpen}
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
