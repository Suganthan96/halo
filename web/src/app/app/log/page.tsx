import { DecisionLog } from "@/components/decision-log";

export const metadata = { title: "HALO · Decisions" };

export default function LogPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-5 pb-10 pt-6">
      <DecisionLog />
    </main>
  );
}
