import { ListenScreen } from "@/components/listen-screen";

export const metadata = { title: "HALO · Listen" };

export default function AppPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col">
      <ListenScreen />
    </main>
  );
}
