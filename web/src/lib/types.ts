export type AgentName = "calliope" | "selene";

export type Turn = { agent: AgentName; text: string };

export type PlanKind = "TRADE" | "BORROW" | "REPAY" | "REBALANCE" | "HOLD";

export type Proposal = {
  id: string;
  kind: PlanKind;
  /** Short line shown in dot-matrix, e.g. "BUY $20 NVDAc" */
  headline: string;
  /** Selene's one-sentence reason */
  reason: string;
  /** Extra facts: weight after, loan level, sources */
  facts: { label: string; value: string }[];
  sources?: { title: string; url: string }[];
  /** Above the user's limits → Face ID / passkey instead of a tap */
  needsPasskey: boolean;
  /** Machine-readable plan for execution (filled in when the vault is connected) */
  plan?: Record<string, unknown>;
};

export type TalkResponse = {
  turns: Turn[];
  proposal?: Proposal;
  /** True while the real AI agents are not configured */
  preview?: boolean;
};
