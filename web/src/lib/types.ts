export type AgentName = "calliope" | "selene";

export type Source = { title: string; url: string };

export type Turn = { agent: AgentName; text: string; sources?: Source[] };

export type PlanKind = "BUY" | "SELL" | "BORROW" | "REPAY" | "PROTECT";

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
  /** Selene's verdict */
  verdict: "AGREE" | "AMEND";
  /** What the browser signs with the approval key, and the sealed ticket the server checks */
  exec: {
    vault: `0x${string}`;
    plan: import("./plan-typed").ExecPlan;
    memo: Omit<import("./plan-typed").Memo, "approval">;
    ticket: string;
  };
  /** A basket: more plans after `exec`, run one after another with the same approval */
  more?: Proposal["exec"][];
};

export type ExecuteResponse = {
  ok: boolean;
  error?: string;
  txHash?: string;
  explorer?: string;
  decision?: { id: number; name: string; result: string };
  say?: { calliope: string; selene?: string };
};

/** Something only the owner can do (rules, withdraw): the browser sends `call` from the passkey wallet. */
export type OwnerActionView = {
  kind: "RULES" | "WITHDRAW";
  headline: string;
  facts: { label: string; value: string }[];
  vault: `0x${string}`;
  call: { to: `0x${string}`; data: `0x${string}` };
};

export type TalkResponse = {
  turns: Turn[];
  proposal?: Proposal;
  ownerAction?: OwnerActionView;
  /** True while the real AI agents are not configured */
  preview?: boolean;
  /** No vault yet: the app shows onboarding */
  needsVault?: boolean;
  checks?: { label: string; ok: boolean; detail: string }[];
  models?: { calliope: string; selene?: string };
};
