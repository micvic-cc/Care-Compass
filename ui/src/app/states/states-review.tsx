"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { CardBoundary } from "@/components/chat-cards/card-boundary";
import { CardFallback } from "@/components/chat-cards/card-fallback";
import { MapCard } from "@/components/chat-cards/map-card";
import { RankingCard } from "@/components/chat-cards/ranking-card";
import { ScheduleCard } from "@/components/chat-cards/schedule-card";
import { Composer } from "@/components/chat-shell/composer";
import { EmptyThread } from "@/components/chat-shell/thread";
import { ErrorNotice, PendingLine, SessionNote } from "@/components/chat-shell/thread-notices";
import { TopBear } from "@/components/chat-shell/top-bear";
import type { BearMood } from "@/components/chat-shell/use-bear-mood";
import { emptyMessageText, invalidOrderText } from "@/components/chat-shell/use-chat-session";
import { mockMapPayload, mockRankingPayload, mockSchedulePayload } from "@/lib/mock-plan";
import styles from "./states-review.module.css";

const mapComponent = { kind: "map" as const, ...mockMapPayload() };
const rankingComponent = { kind: "ranking" as const, ...mockRankingPayload() };
const savedSchedule = { kind: "schedule" as const, ...mockSchedulePayload([1, 2, 3, 4], true) };
const unsavedSchedule = { kind: "schedule" as const, ...mockSchedulePayload([2, 1, 3, 4], false) };

function noop() {}

const bearMoods: { mood: BearMood; label: string }[] = [
  { mood: "idle", label: "Idle" },
  { mood: "working", label: "Working" },
  { mood: "done", label: "Done" },
];

/**
 * Shows the top center bear in each mood. The done bear plays the
 * clipboard once and holds the last frame here, because the review page
 * does not return it to idle.
 */
function TopBearMoods() {
  return (
    <ul className={styles.bearMoods}>
      {bearMoods.map(({ mood, label }) => (
        <li key={mood} className={styles.bearMood}>
          <TopBear mood={mood} restSize={64} activeSize={88} onDone={noop} />
          <span className={styles.label}>{label}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Gives a fake voice level for the review page: two seconds of a slow sine
 * wave, like speech, then one second of silence.
 */
function fakeVoiceLevel(): number {
  const seconds = performance.now() / 1000;
  const speaking = seconds % 3 < 2;
  return speaking ? 0.35 + 0.35 * Math.sin(seconds * 5) * Math.sin(seconds * 1.3) ** 2 : 0;
}

function subscribeToNothing() {
  return () => {};
}

/**
 * Throws once the page runs in the browser. Error boundaries do not run
 * on the server, so a card that threw there would stop the build.
 */
function ThrowingCard(): ReactNode {
  const inBrowser = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  if (inBrowser) {
    throw new Error("This card fails on purpose for the review page.");
  }
  return null;
}

function State({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.state}>
      <h2 className={styles.label}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * Shows every chat card and every error state at once with mock data, so
 * a reviewer can check them without making them happen.
 */
export function StatesReview() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Chat cards and error states</h1>
        <p className={styles.subtitle}>
          Each failure keeps the user&apos;s message and gives one next step. The cards here use mock data.
        </p>
      </header>

      <div className={styles.grid}>
        <State title="Map card">
          <MapCard component={mapComponent} />
        </State>
        <State title="Ranking card">
          <RankingCard component={rankingComponent} onUseOrder={noop} />
        </State>
        <State title="Schedule card">
          <ScheduleCard component={savedSchedule} onRetrySave={noop} />
        </State>
        <State title="Empty chat with plan filters">
          <EmptyThread county="bronx" onSuggest={noop} disabled={false} />
        </State>
        <State title="Top bear: idle, working (map) and done (clipboard once)">
          <TopBearMoods />
        </State>
        <State title="Loading line with the live step">
          <PendingLine step="The planner is ranking neighborhoods." />
        </State>
        <State title="E1 agent did not answer">
          <ErrorNotice code="agent_unreachable" onRetry={noop} disabled={false} />
        </State>
        <State title="E2 slow reply (after 20 s)">
          <PendingLine step="The planner is ranking neighborhoods." slowAfterMs={0} />
        </State>
        <State title="E3 timeout (90 s)">
          <ErrorNotice code="timeout" onRetry={noop} disabled={false} />
        </State>
        <State title="E4 offline">
          <Composer draft="" online={false} pending={false} onChange={noop} onSubmit={noop} />
        </State>
        <State title="E5 bad card data">
          <CardFallback />
        </State>
        <State title="E5 card that throws">
          <CardBoundary>
            <ThrowingCard />
          </CardBoundary>
        </State>
        <State title="E6 session lost">
          <SessionNote />
        </State>
        <State title="E7 invalid typed order">
          <Composer draft="2, 2, 5" error={invalidOrderText(4)} online pending={false} onChange={noop} onSubmit={noop} />
        </State>
        <State title="E8 schedule not saved">
          <ScheduleCard component={unsavedSchedule} onRetrySave={noop} />
        </State>
        <State title="E9 empty reply">
          <ErrorNotice code="empty_reply" onRetry={noop} disabled={false} />
        </State>
        <State title="E10 bad request">
          <Composer draft="" error={emptyMessageText} online pending={false} onChange={noop} onSubmit={noop} />
        </State>
        <State title="Voice input (fake level: speech, then a pause)">
          <Composer
            draft=""
            online
            pending={false}
            listeningPreview={fakeVoiceLevel}
            onChange={noop}
            onSubmit={noop}
          />
        </State>
      </div>
    </main>
  );
}
