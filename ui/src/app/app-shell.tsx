"use client";

import type { PastPlan } from "@/lib/past-plans";
import { useState } from "react";
import { PlanResultCard } from "@/components/chat-cards/plan-result-card";
import type { CardActions } from "@/components/chat-cards/chat-component-view";
import { AssistantPanel, type PanelTab } from "@/components/chat-shell/assistant-panel";
import { TopBear } from "@/components/chat-shell/top-bear";
import { Composer } from "@/components/chat-shell/composer";
import { ConfirmDialog } from "@/components/chat-shell/confirm-dialog";
import { BottomNav, NavRail } from "@/components/chat-shell/nav";
import { PlanView } from "@/components/chat-shell/plan-view";
import { SettingsDialog } from "@/components/chat-shell/settings-dialog";
import styles from "@/components/chat-shell/shell.module.css";
import type { TabId } from "@/components/chat-shell/tabs";
import { Thread } from "@/components/chat-shell/thread";
import { useBearMood } from "@/components/chat-shell/use-bear-mood";
import { useChatSession } from "@/components/chat-shell/use-chat-session";
import { useMotionReady } from "@/components/chat-shell/use-motion-ready";
import { useOnline } from "@/components/chat-shell/use-online";
import { WorkflowView } from "@/components/chat-shell/workflow-view";
import { GuideScreen } from "@/components/guide/guide-screen";
import { MapWorkspace } from "@/components/map-workspace/map-workspace";
import { ScheduleScreen } from "@/components/map-workspace/schedule-screen";
import { useClinicWorkspace } from "@/components/map-workspace/use-clinic-workspace";
import type { ChatTurn } from "@/lib/chat-types";
import type { CountyKey, PipelineStages } from "@/lib/map-types";
import { detectAgentRole } from "@/lib/stream-parser";
import { useSettings } from "@/lib/settings";
import { orderMessage } from "@/lib/typed-order";

export const saveAgainMessage = "Save the schedule again.";

const maxLiveStepLength = 160;

function liveStep(stages: PipelineStages, latestTurn: ChatTurn | undefined): string {
  if (stages.explainer === "running") return "The explainer is writing why each stop was chosen.";
  if (stages.auditor === "running") return "The auditor is checking who the stops reach.";
  const coordinatorText = latestTurn && detectAgentRole(latestTurn.author) === null ? latestTurn.text : "";
  if (coordinatorText && coordinatorText.length <= maxLiveStepLength) return coordinatorText;
  return "The planner is ranking neighborhoods from health, access and transit data.";
}

/**
 * The app: one chat and one plan shared by every page. The map and the
 * schedule show the chat in a side panel; the Chat page shows it full
 * width with the plan and the agents' workflow beside it.
 */
export function AppShell() {
  const online = useOnline();
  const [tab, setTab] = useState<TabId>("map");
  const [panelTab, setPanelTab] = useState<PanelTab>("chat");
  const [mapPanelOpen, setMapPanelOpen] = useState(true);
  const [chatPanelOpen, setChatPanelOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, updateSettings] = useSettings();
  const [removedPastStops, setRemovedPastStops] = useState<Record<string, readonly string[]>>({});
  const ws = useClinicWorkspace();

  const chat = useChatSession({
    online,
    replay: settings.replay,
    county: ws.county,
    onStreamEvent: (event) => ws.applyStreamEvent(event),
    onRunStart: (runCounty: CountyKey) => {
      if (runCounty !== ws.county) ws.switchCounty(runCounty);
      ws.beginRun();
    },
  });

  const motionReady = useMotionReady();
  const lastItem = chat.items.at(-1);
  const replied = lastItem?.type === "turn" && lastItem.turn.author !== "you";
  const [bearMood, finishBear] = useBearMood(chat.pending, replied);

  const lastUserIndex = chat.items.findLastIndex((item) => item.type === "turn" && item.turn.author === "you");
  const latestRunTurns = chat.items
    .slice(lastUserIndex + 1)
    .flatMap((item) => (item.type === "turn" ? [item.turn] : []));
  const pendingStep = liveStep(ws.stages, latestRunTurns.at(-1));

  function switchCounty(next: CountyKey) {
    if (next === ws.county) return;
    ws.switchCounty(next);
    chat.clearChat();
  }

  function openPanel(nextPanelTab: PanelTab) {
    setPanelTab(nextPanelTab);
    if (tab === "chat") setChatPanelOpen(true);
    if (tab === "map") setMapPanelOpen(true);
  }

  function showOnMap(geoid?: string) {
    setTab("map");
    if (geoid) ws.focusStop(geoid);
  }

  function editPlan() {
    setTab("map");
    setMapPanelOpen(true);
    setPanelTab("plan");
  }

  function clearSession() {
    chat.clearChat();
    ws.reset();
    setConfirmClear(false);
  }

  const actions: CardActions = {
    onUseOrder: (order) => {
      ws.applyDayOrder(order);
      chat.send(orderMessage(order));
    },
    onRetrySave: () => chat.send(saveAgainMessage),
    mapData: ws.mapData,
    onOpenMap: showOnMap,
    onOpenSchedule: () => setTab("schedule"),
    disabled: chat.pending || !online,
  };

  const chatView = (
    <>
      <div className={`${styles.scroll} ${styles.fadeAll}`} data-thread-scroll>
        <div className={`${styles.content} ${chat.items.length === 0 ? styles.contentFull : ""}`}>
          <Thread
            items={chat.items}
            pending={chat.pending}
            pendingStep={pendingStep}
            county={ws.county}
            actions={actions}
            renderPlan={(item) => (
              <PlanResultCard
                plan={item.plan}
                county={item.county}
                mapData={ws.mapData}
                tractIndex={ws.tractIndex}
                onOpenMap={showOnMap}
                onEditPlan={editPlan}
              />
            )}
            onRetry={chat.retry}
            onRevealed={chat.markRevealed}
            onSuggest={chat.submitMessage}
            onShowReasoning={() => openPanel("workflow")}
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
  );

  const planView = (
    <PlanView
      plan={ws.plan}
      audit={ws.audit}
      auditStale={ws.auditStale}
      auditingCustom={ws.auditingCustom}
      approved={ws.approved}
      pending={chat.pending}
      tractIndex={ws.tractIndex}
      onSwapDays={ws.swapStopDays}
      onRemoveDay={ws.removeStopForDay}
      onShowOnMap={showOnMap}
      onReAudit={() => void ws.reAuditCustomStops()}
      onApprove={ws.approvePlan}
    />
  );

  const workflowView = <WorkflowView turns={latestRunTurns} stages={ws.stages} audit={ws.audit} />;

  function togglePastStop(planId: string, geoid: string) {
    setRemovedPastStops((current) => {
      const removed = current[planId] ?? [];
      const next = removed.includes(geoid) ? removed.filter((id) => id !== geoid) : [...removed, geoid];
      return { ...current, [planId]: next };
    });
  }

  function openPastPlan(past: PastPlan) {
    ws.openPastPlan(past);
    setTab("map");
    setMapPanelOpen(true);
    setPanelTab("plan");
  }

  const panelTabs: readonly PanelTab[] = tab === "chat" ? ["plan", "workflow"] : ["chat", "plan", "workflow"];
  const panelOpen = tab === "schedule" || (tab === "map" && mapPanelOpen) || (tab === "chat" && chatPanelOpen);
  const status = chat.pending ? "The agents are working" : ws.countyLabel;

  return (
    <div className={styles.shell} data-motion={motionReady ? "ready" : undefined}>
      <span className={styles.desktopOnly}>
        <NavRail tab={tab} onTab={setTab} onOpenSettings={() => setSettingsOpen(true)} />
      </span>
      <main
        className={styles.column}
        data-panel={panelOpen ? "open" : undefined}
        data-panel-inset={tab === "map" ? undefined : ""}
      >
        <div key={tab} className={styles.view}>
          {tab === "chat" && (
            <>
              <header className={styles.chatHeader}>
                <TopBear mood={bearMood} restSize={64} activeSize={72} onDone={finishBear} />
                <p className={styles.chatName}>{settings.bearName}</p>
                <p className={styles.chatStatus}>{status}</p>
              </header>
              {chatView}
            </>
          )}
          {tab === "map" && (
            <MapWorkspace
              ws={{ ...ws, switchCounty }}
              pending={chat.pending}
              bearMood={bearMood}
              onBearDone={finishBear}
              panelOpen={mapPanelOpen}
              onTogglePanel={() => setMapPanelOpen((open) => !open)}
              onOpenPlan={editPlan}
              onAsk={chat.submitMessage}
            />
          )}
          {tab === "schedule" && (
            <ScheduleScreen
              ws={{ ...ws, switchCounty }}
              onInspectOnMap={showOnMap}
              onOpenPastPlan={openPastPlan}
              removedStops={removedPastStops}
              onTogglePastStop={togglePastStop}
            />
          )}
          {tab === "guide" && <GuideScreen />}
        </div>
      </main>
      {tab !== "guide" && (
        <AssistantPanel
          open={panelOpen}
          closable={tab !== "schedule"}
          tabs={panelTabs}
          activeTab={panelTab}
          bearName={settings.bearName}
          bearMood={bearMood}
          status={status}
          views={{ chat: chatView, plan: planView, workflow: workflowView }}
          footer={
            <button
              type="button"
              className={styles.clearChat}
              disabled={chat.items.length === 0 || chat.pending}
              onClick={() => setConfirmClear(true)}
            >
              Clear chat
            </button>
          }
          onTabChange={setPanelTab}
          onBearDone={finishBear}
          onClose={() => (tab === "chat" ? setChatPanelOpen(false) : setMapPanelOpen(false))}
        />
      )}
      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        canClear={chat.items.length > 0 && !chat.pending}
        onChange={updateSettings}
        onClearChat={() => {
          setSettingsOpen(false);
          setConfirmClear(true);
        }}
        onClose={() => setSettingsOpen(false)}
      />
      <ConfirmDialog
        open={confirmClear}
        title="Clear the chat?"
        body="This removes the messages and the draft plan, and starts a new agent session. You cannot undo it."
        confirmLabel="Clear chat"
        onConfirm={clearSession}
        onCancel={() => setConfirmClear(false)}
      />
      <BottomNav tab={tab} onTab={setTab} onOpenSettings={() => setSettingsOpen(true)} />
    </div>
  );
}
