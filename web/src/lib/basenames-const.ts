import type { Address } from "viem";

/** Basenames contracts on Base Sepolia (*.basetest.eth). */
export const BASENAMES = {
  registry: "0x1493b2567056c2181630115660963E13A8E32735",
  resolver: "0x6533C94869D28fAA8dF77cc63f9e2b2D6Cf77eBA",
  reverseRegistrar: "0x876eF94ce0773052a2f81921E70FF25a5e76841f",
} as const satisfies Record<string, Address>;
