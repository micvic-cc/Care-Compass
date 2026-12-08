"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { CardFallback } from "./card-fallback";

type CardBoundaryProps = { children: ReactNode };
type CardBoundaryState = { failed: boolean };

/**
 * Catches an error that a chat card throws while it renders. The card
 * shows the fallback, and the rest of the chat keeps working.
 */
export class CardBoundary extends Component<CardBoundaryProps, CardBoundaryState> {
  state: CardBoundaryState = { failed: false };

  static getDerivedStateFromError(): CardBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("A chat card failed to render", error, info.componentStack);
  }

  render() {
    return this.state.failed ? <CardFallback /> : this.props.children;
  }
}
