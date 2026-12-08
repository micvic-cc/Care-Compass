export type ToolCall = {
  name: string;
  args: Record<string, unknown>;
};

export type ChatTurn = {
  id: string;
  author: string;
  text: string;
  toolCalls: ToolCall[];
};

export type ChatRequest = {
  sessionId?: string;
  message: string;
};

export type ChatResponse = {
  sessionId: string;
  turns: ChatTurn[];
  source: "agent" | "mock";
};
