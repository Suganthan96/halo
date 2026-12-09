import { DotText } from "@/components/dot-text";

export const metadata = { title: "HALO · offline" };

/** Shown by the service worker when there's no connection. Nothing can trade offline. */
export default function Offline() {
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center gap-6 bg-blue px-6 text-center text-white">
      <div className="w-48">
        <DotText text="HALO" dot={8} gap={2} color="#fff" />
      </div>
      <p className="max-w-sm text-lg">You’re offline. Calliope and Selene need a connection, and nothing moves without one.</p>
      <a href="/app" className="rounded-full border border-white px-6 py-3">Try again</a>
    </main>
  );
}
