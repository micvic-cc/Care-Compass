"use client";

import { useCallback, useMemo, useState } from "react";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import type { AgentRoleKey } from "@/components/chat-shell/agent-collaboration-viz";
import { BearCutout } from "@/components/chat-shell/bear-cutout";
import { Composer } from "@/components/chat-shell/composer";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import styles from "@/components/chat-shell/shell.module.css";
import { planPanelId, SidePanel, type SupportingAgentEntry } from "@/components/chat-shell/side-panel";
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
import { MissionLaunchScreen } from "@/components/map-workspace/mission-launch-screen";
import { ScheduleScreen } from "@/components/map-workspace/schedule-screen";
import { useClinicWorkspace } from "@/components/map-workspace/use-clinic-workspace";
import type { ChatSuccess, MapComponent, RankingComponent } from "@/lib/chat-types";
import type { ChatStreamEvent, CountyKey, PipelineStages, PlanStop, StageState } from "@/lib/map-types";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

function roleForAuthor(author: string): AgentRoleKey {
  const lower = author.toLowerCase();
  if (lower.includes("audit") || lower.includes("equity")) return "auditor";
  if (lower.includes("explain") || lower.includes("writer") || lower.includes("outreach")) return "explainer";
  return "planner";
}

function miniDotClass(state: StageState): string {
  if (state === "running") return styles.miniDotRunning;
  if (state === "done") return styles.miniDotDone;
  if (state === "revise") return styles.miniDotRevise;
  return "";
}

export function Chat() {
  const online = useOnline();
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const [tab, setTab] = useState<TabId>("map");
  const ws = useClinicWorkspace();

  const handleChatStreamEvent = useCallback(
    (ev: ChatStreamEvent, activeCounty: CountyKey) => {
      ws.syncFromChatStreamEvent(ev, activeCounty);
    },
    [ws],
  );

  const handleChatReply = useCallback(
    (reply: ChatSuccess, activeCounty: CountyKey) => {
      ws.syncFromChatReply(reply, activeCounty);
      if (reply.plan) {
        return;
      }
      let mapComp: MapComponent | undefined;
      let rankComp: RankingComponent | undefined;
      for (const turn of reply.turns) {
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

  const chat = useChatSession(online, ws.county, handleChatReply, handleChatStreamEvent);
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

  function handleTabSelect(nextTab: TabId) {
    if (nextTab === "map" && tab === "map" && ws.missionBriefingOpen) {
      ws.setMissionBriefingOpen(false);
      return;
    }
    if (nextTab !== "map") {
      ws.setMissionBriefingOpen(false);
    }
    setTab(nextTab);
  }

  function openMissionSetup() {
    setTab("map");
    ws.setMissionBriefingOpen(true);
  }

  function inspectStopOnMap(geoid?: string) {
    ws.setMissionBriefingOpen(false);
    setTab("map");
    if (geoid) {
      ws.focusStop(geoid);
    }
  }

  function drillStreetOnMap(day: number, geoid: string) {
    ws.setMissionBriefingOpen(false);
    setTab("map");
    void ws.openStreetDrilldown(day, geoid);
  }

  // Derive supporting-agent trace & live collaboration stages for the Chat Audit Drawer
  const { supportingAgents, chatStages } = useMemo(() => {
    const entries: SupportingAgentEntry[] = [];
    let sawPlanner = false;
    let sawAuditor = false;
    let sawAuditorFlag = false;
    let sawExplainer = false;

    for (const item of chat.items) {
      if (item.type !== "turn" || item.turn.author === "you") continue;
      const role = roleForAuthor(item.turn.author);
      if (role === "planner") sawPlanner = true;
      if (role === "auditor") {
        sawAuditor = true;
        if (/flag|reject|revise|shortfall|swap|skews/i.test(item.turn.text)) {
          sawAuditorFlag = true;
        }
      }
      if (role === "explainer") sawExplainer = true;
      if (item.turn.text || item.turn.toolCalls.length > 0) {
        entries.push({
          id: item.turn.id,
          role,
          authorLabel: item.turn.author,
          text: item.turn.text,
          toolCalls: item.turn.toolCalls,
        });
      }
    }

    // Fall back to workspace SSE turns if the user ran the plan from Map / Schedule
    if (entries.length === 0 && ws.turns.length > 0) {
      for (const turn of ws.turns) {
        if (turn.author === "you") continue;
        const role = roleForAuthor(turn.author);
        entries.push({
          id: turn.id,
          role,
          authorLabel: turn.author,
          text: turn.text,
          toolCalls: turn.toolCalls.map((c) => ({ name: c.name, args: c.args ?? {} })),
        });
      }
    }

    const hasLiveStage =
      ws.stages.planner !== "idle" || ws.stages.auditor !== "idle" || ws.stages.explainer !== "idle";
    const stages: PipelineStages = chat.pending
      ? hasLiveStage
        ? ws.stages
        : { planner: "running", auditor: "idle", explainer: "idle" }
      : hasLiveStage
        ? ws.stages
        : entries.length > 0 && (sawPlanner || sawAuditor || sawExplainer)
          ? {
              planner: sawPlanner ? "done" : "idle",
              auditor: sawAuditor ? (sawAuditorFlag ? "revise" : "done") : "idle",
              explainer: sawExplainer ? "done" : "idle",
            }
          : ws.stages;

    return { supportingAgents: entries, chatStages: stages };
  }, [chat.items, chat.pending, ws.stages, ws.turns]);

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

  const alternateCount = Math.max(0, ws.rankedLocations.length - (ws.plan?.stops.length ?? 0));

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={handleTabSelect} panelOpen={panelOpen} onTogglePanel={togglePanel} />
      </span>
      <main className={styles.column}>
        {tab === "chat" && (
          <>
            <TopBar
              source={chat.source}
              sessionId={chat.sessionId}
              county={ws.county}
              onCountyChange={handleCountySwitch}
              bearMood={bearMood}
              onBearDone={finishBear}
              onOpenSchedule={() => setTab("schedule")}
            />
            <div className={styles.agentStrip} aria-label="Supporting agents live status">
              <div className={styles.agentStripStages}>
                <span className={styles.miniStage}>
                  <span className={`${styles.miniDot} ${miniDotClass(chatStages.planner)}`} />
                  1. Planner
                </span>
                <span className={styles.miniStage}>
                  <span className={`${styles.miniDot} ${miniDotClass(chatStages.auditor)}`} />
                  2. Auditor
                </span>
                <span className={styles.miniStage}>
                  <span className={`${styles.miniDot} ${miniDotClass(chatStages.explainer)}`} />
                  3. Explainer
                </span>
              </div>
              <button
                type="button"
                className={styles.auditDrawerBtn}
                aria-expanded={panelOpen}
                aria-controls={planPanelId}
                onClick={togglePanel}
              >
                {panelOpen ? "Hide Audit Drawer" : "Audit Drawer"}
              </button>
            </div>
          </>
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
                    onOpenAuditDrawer={() => setPanelOpen(true)}
                    supportingAgentCount={supportingAgents.length}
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

          {tab === "map" &&
            (ws.missionBriefingOpen ? (
              <MissionLaunchScreen
                county={ws.county}
                selectedKits={ws.selectedKits}
                customTools={ws.customTools}
                hasExistingPlan={Boolean(ws.plan && ws.plan.stops.length > 0)}
                onSelectCounty={handleCountySwitch}
                onToggleKit={ws.toggleVanKit}
                onChangeCustomTools={ws.setCustomTools}
                onLaunchMission={ws.launchMission}
                onSkipToMap={() => ws.setMissionBriefingOpen(false)}
              />
            ) : (
              <MapWorkspace
                ws={syncedWs}
                onOpenSchedule={() => handleTabSelect("schedule")}
                onOpenAudit={() => handleTabSelect("check")}
              />
            ))}

          {tab === "schedule" && (
            <ScheduleScreen
              ws={syncedWs}
              onInspectOnMap={inspectStopOnMap}
              onDrillStreetOnMap={drillStreetOnMap}
              onOpenAudit={() => handleTabSelect("check")}
              onOpenFlyers={() => handleTabSelect("flyers")}
              onOpenMissionSetup={openMissionSetup}
            />
          )}

          {tab === "check" && (
            <AuditScreen
              ws={syncedWs}
              onInspectOnMap={inspectStopOnMap}
              onOpenSchedule={() => handleTabSelect("schedule")}
            />
          )}

          {tab === "flyers" && (
            <FlyerScreen
              ws={syncedWs}
              onOpenSchedule={() => handleTabSelect("schedule")}
              onOpenMissionSetup={openMissionSetup}
            />
          )}
        </div>
      </main>
      <SidePanel
        open={tab === "chat" && panelOpen}
        countyName={ws.countyLabel}
        ranking={latestOfKind(chat.items, "ranking")}
        schedule={latestOfKind(chat.items, "schedule")}
        plan={ws.plan}
        audit={ws.audit}
        alternateCount={alternateCount}
        stages={chatStages}
        supportingAgents={supportingAgents}
        pending={chat.pending || ws.pending}
        bearMood={bearMood}
        canClear={chat.items.length > 0 && !chat.pending}
        onBearDone={finishBear}
        onClear={chat.clearChat}
        onClose={() => setPanelOpen(false)}
        onOpenMap={() => setTab("map")}
        onOpenAudit={() => setTab("check")}
        onOpenFlyers={() => setTab("flyers")}
      />
      <BottomNav tab={tab} onTab={handleTabSelect} />
    </div>
  );
}
