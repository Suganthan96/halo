import { ListenScreen } from "@/components/listen-screen";
import { CloseIfFramed } from "@/components/back-to-halo";

export const metadata = { title: "HALO · Listen" };

export default function AppPage() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col">
      <CloseIfFramed>
        <ListenScreen />
      </CloseIfFramed>
    </main>
  );
}
