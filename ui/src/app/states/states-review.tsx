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
import { emptyMessageText, invalidOrderText } from "@/components/chat-shell/use-chat-session";
import { mockMapPayload, mockRankingPayload, mockSchedulePayload } from "@/lib/mock-plan";
import styles from "./states-review.module.css";

const mapComponent = { kind: "map" as const, ...mockMapPayload() };
const rankingComponent = { kind: "ranking" as const, ...mockRankingPayload() };
const savedSchedule = { kind: "schedule" as const, ...mockSchedulePayload([1, 2, 3, 4], true) };
const unsavedSchedule = { kind: "schedule" as const, ...mockSchedulePayload([2, 1, 3, 4], false) };

function noop() {}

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

function State({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.state}>
      <h2 className={styles.label}>
        {id} · {title}
      </h2>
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
        <span className={styles.label}>Review</span>
        <h1 className={styles.title}>Chat cards and error states</h1>
      </header>

      <div className={styles.grid}>
        <State id="Card" title="Map">
          <MapCard component={mapComponent} />
        </State>
        <State id="Card" title="Ranking">
          <RankingCard component={rankingComponent} onUseOrder={noop} />
        </State>
        <State id="Card" title="Schedule, saved">
          <ScheduleCard component={savedSchedule} onRetrySave={noop} />
        </State>
        <State id="Empty" title="Panel closed">
          <EmptyThread panelOpen={false} />
        </State>
        <State id="E1" title="Agent unreachable">
          <ErrorNotice code="agent_unreachable" onRetry={noop} disabled={false} />
        </State>
        <State id="E2" title="Slow reply">
          <PendingLine slowAfterMs={0} />
        </State>
        <State id="E3" title="Timeout">
          <ErrorNotice code="timeout" onRetry={noop} disabled={false} />
        </State>
        <State id="E4" title="Offline">
          <Composer draft="" online={false} pending={false} onChange={noop} onSubmit={noop} />
        </State>
        <State id="E5" title="Bad component data">
          <CardFallback />
        </State>
        <State id="E5" title="Card that throws">
          <CardBoundary>
            <ThrowingCard />
          </CardBoundary>
        </State>
        <State id="E6" title="Session lost">
          <SessionNote />
        </State>
        <State id="E7" title="Invalid typed order">
          <Composer draft="1, 1, 2" error={invalidOrderText(4)} online pending={false} onChange={noop} onSubmit={noop} />
        </State>
        <State id="E8" title="Schedule not saved">
          <ScheduleCard component={unsavedSchedule} onRetrySave={noop} />
        </State>
        <State id="E9" title="Empty reply">
          <ErrorNotice code="empty_reply" onRetry={noop} disabled={false} />
        </State>
        <State id="E10" title="Bad request">
          <Composer draft="" error={emptyMessageText} online pending={false} onChange={noop} onSubmit={noop} />
        </State>
      </div>
    </main>
  );
}
