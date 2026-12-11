"use client";

import { nameHref } from "@/lib/names-href";
import { useCallback, useEffect, useRef, useState } from "react";
import { type RingMode } from "@/components/halo-ring";
import { AgentBots } from "@/components/agent-bots";
import { DotText } from "@/components/dot-text";
import { WakeRecognizer, speechSupported } from "@/lib/voice/recognizer";
import { speak, stopSpeaking, unlockSpeech } from "@/lib/voice/tts";
import { EarbudTaps, type Tap } from "@/lib/voice/earbuds";
import { MATCH, savedVoiceprint, voiceIdAvailable, VoiceVerifier } from "@/lib/voice/voiceprint";
import { VoiceSetup } from "@/components/voice-setup";
import { MicLevel } from "@/lib/voice/mic-level";
import { newCode, readDecision } from "@/lib/approval";
import type { OwnerActionView, AgentName, ExecuteResponse, Proposal, Source, TalkResponse } from "@/lib/types";
import { Onboard, VaultPanel, type VaultView } from "@/components/vault-panel";
import { deviceAccount, savedVault, saveVault, signPlan, type SavedVault } from "@/lib/device";
import { savedOwner, sendCallsWithPasskey, signPlanWithPasskey } from "@/lib/passkey";
import { adoptDeviceOwner, savedDevicePasskey } from "@/lib/device-passkey";
import { marketAnnouncements, marketLine } from "@/lib/voice/clock";

type Msg = { id: number; who: AgentName | "you"; text: string; link?: { href: string; label: string }; sources?: Source[] };
type Pending = Proposal & { code: number; expiresAt: number };

const APPROVAL_MS = 120_000;
let msgId = 0;

export function ListenScreen() {
  const [started, setStarted] = useState(false);
  const micChannel = useRef<BroadcastChannel | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [mode, setMode] = useState<RingMode>("off");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState(""); // last thing heard without the wake word
  const [armed, setArmed] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [ownerPending, setOwnerPending] = useState<OwnerActionView | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [earbuds, setEarbuds] = useState(false);
  const verifier = useRef<VoiceVerifier | null>(null);
  const [voiceId, setVoiceId] = useState<"off" | "on" | "unsupported">("off");
  const [typed, setTyped] = useState("");
  const [handsFree, setHandsFree] = useState(true); // on by default; the pill turns it off
  useEffect(() => {
    if (localStorage.getItem("halo.handsFree") === "0") queueMicrotask(() => setHandsFree(false));
  }, []);
  const [now, setNow] = useState(0);
  const [preview, setPreview] = useState(false);
  const [vault, setVault] = useState<SavedVault | null>(null);
  const [view, setView] = useState<VaultView | null>(null);
  const [clock, setClock] = useState("");
  const alertBlock = useRef<string | undefined>(undefined);
  const spokenAlerts = useRef(new Set<string>());
  const vaultRef = useRef<SavedVault | null>(null);
  const approvalKeyRef = useRef<string | null>(null); // the vault's device approval key, from chain
  const history = useRef<{ who: "you" | AgentName; text: string }[]>([]);
  const resumed = useRef(false); // chat restored from this session: no second introduction

  // Keep the chat for this browser session, so leaving for a record (or a reload) doesn't wipe it.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("halo.chat") || "[]") as Msg[];
      if (saved.length) {
        msgId = Math.max(msgId, ...saved.map((m) => m.id));
        history.current = saved.slice(-10).map((m) => ({ who: m.who, text: m.text }));
        resumed.current = true;
        queueMicrotask(() => setMsgs(saved));
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (msgs.length) sessionStorage.setItem("halo.chat", JSON.stringify(msgs.slice(-30)));
  }, [msgs]);

  // A link inside the record viewer asked to go back to HALO: close the viewer.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === window.location.origin && (e.data as { type?: string })?.type === "halo:close-viewer") setViewer(null);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const refresh = useCallback(async () => {
    const v = vaultRef.current;
    if (!v) return;
    const r = await fetch(`/api/vault?address=${v.address}`).then((x) => x.json()).catch(() => null);
    if (r && !r.error) {
      approvalKeyRef.current = r.approvalKey ?? null;
      // Owner actions follow this vault's owner. If it's a device-passkey wallet, this device's synced
      // passkey can sign for it (public key read from the chain).
      if (r.owner) {
        localStorage.setItem("halo.owner", r.owner);
        void adoptDeviceOwner(r.owner);
      }
      setView({
        name: r.name,
        usdc: r.usdc,
        total: r.total,
        debt: r.debt,
        decisions: r.decisions,
        holdings: r.holdings.filter((h: VaultView["holdings"][number]) => h.value > 0.005 || h.debt >= 0.005),
      });
    }
  }, []);

  useEffect(() => {
    const v = savedVault();
    vaultRef.current = v;
    // Restore after hydration (localStorage is browser-only).
    queueMicrotask(() => setVault(v));
    if (v) void refresh();
    const id = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(id);
  }, [refresh]);

  const rec = useRef<WakeRecognizer | null>(null);
  const taps = useRef<EarbudTaps | null>(null);
  const mic = useRef<MicLevel | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const lastSpoken = useRef<{ agent: AgentName; text: string } | null>(null);
  const busy = useRef(false);

  /** Keep the ref and the state in step (the ref is read inside voice callbacks). */
  const updatePending = (p: Pending | null) => {
    pendingRef.current = p;
    setPending(p);
  };

  const getLevel = useCallback(() => mic.current?.level() ?? 0, []);

  const add = (who: Msg["who"], text: string, link?: Msg["link"], sources?: Source[]) => {
    history.current = [...history.current.slice(-10), { who, text }];
    setMsgs((m) => [...m.slice(-30), { id: ++msgId, who, text, link, sources }]);
  };

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 3500);
  };

  /** Speak one agent line: pause listening so the agent doesn't hear itself. */
  const say = useCallback(async (agent: AgentName, text: string, sources?: Source[]) => {
    lastSpoken.current = { agent, text };
    add(agent, text, undefined, sources);
    rec.current?.pause();
    verifier.current?.pause();
    setMode(agent);
    await speak(agent, text);
    setMode("idle");
    verifier.current?.resume();
    rec.current?.resume();
  }, []);

  const decide = useCallback(
    async (approve: boolean, how: string) => {
      const p = pendingRef.current;
      if (!p) return;
      updatePending(null);
      if (approve) {
        add("you", `Approved (${how})`);
        setMode("thinking");
        try {
          const owner = savedOwner();
          // Face ID when the plan needs it, or when this browser's key isn't the vault's approval key
          // (e.g. the vault was opened on another device): the owner can always approve.
          const keyIsOurs =
            !approvalKeyRef.current || approvalKeyRef.current.toLowerCase() === deviceAccount().address.toLowerCase();
          // A vault owned by this device's passkey always confirms with Touch ID / Face ID.
          const devicePasskey = Boolean(owner && savedDevicePasskey()?.address.toLowerCase() === owner.toLowerCase());
          const usePasskey = Boolean(owner && (p.needsPasskey || !keyIsOurs || devicePasskey));
          const approval = usePasskey ? (devicePasskey ? `passkey (Touch ID / Face ID, ${how})` : "passkey (Base Account)") : how;
          // A basket runs its plans one after another under the same approval.
          const execs = [p.exec, ...(p.more ?? [])];
          const done: string[] = [];
          for (const [i, ex] of execs.entries()) {
            // One Touch ID approves the whole set: later steps are signed with this device's approval key
            // (unless a step is over the passkey limit, or this device doesn't hold the key).
            const stepPasskey = usePasskey && (i === 0 || !keyIsOurs || p.needsPasskey);
            const memo = { ...ex.memo, approval: stepPasskey ? approval : i > 0 ? `${how}, same approval as step 1` : how };
            const userSig = stepPasskey
              ? await signPlanWithPasskey(owner!, ex.vault, ex.plan, memo)
              : await signPlan(ex.vault, ex.plan, memo);
            const r = (await fetch("/api/execute", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ticket: ex.ticket, approval: memo.approval, userSig }),
            }).then((x) => x.json())) as ExecuteResponse;
            if (!r.ok) {
              await say(
                "selene",
                `${execs.length > 1 ? `Step ${i + 1} of ${execs.length} stopped: ` : ""}${r.error ?? "That didn't go through. Nothing moved."}`,
              );
              break;
            }
            done.push(r.decision?.result ?? "done");
            if (r.decision && r.explorer) {
              add("selene", `Recorded on chain as ${r.decision.name}`, { href: nameHref(r.decision.name), label: "view record ↗" });
            }
            if (execs.length === 1) {
              await say("calliope", r.say?.calliope ?? "Done.");
              rec.current?.pause();
              setMode("selene");
              await speak("selene", r.say?.selene ?? "Recorded on chain.");
              rec.current?.resume();
            }
          }
          if (execs.length > 1 && done.length) await say("calliope", `Done: I ${done.join(", then ")}.`);
          if (done.length) {
            flash(`✓ ${done.length > 1 ? `${done.length} steps done` : done[0]}`);
            void refresh();
          }
        } catch (e) {
          const msg = (e as Error)?.message ?? "";
          const keyIsOurs =
            !approvalKeyRef.current || approvalKeyRef.current.toLowerCase() === deviceAccount().address.toLowerCase();
          if (!keyIsOurs && /Base Account/.test(msg)) {
            await say(
              "selene",
              "This app isn't the device that set up this vault, so approving needs the owner's passkey, and Base Account can't sign on Base Sepolia. Open HALO in the browser where you created this vault, or create a new vault here with a passkey on this device. Nothing moved.",
            );
          } else if (/NotAllowed|cancel|abort|denied|rejected/i.test(msg)) {
            await say("selene", "The approval was cancelled. Nothing moved.");
          } else {
            await say("selene", `That didn't go through${msg ? `: ${msg.split("\n")[0].slice(0, 160)}` : ""}. Nothing moved.`);
          }
        } finally {
          setMode("idle");
        }
      } else {
        add("you", `Rejected (${how})`);
        await say("selene", "Okay, nothing happens.");
        void logUserRejection(p.exec.vault, p.headline, `rejected by you (${how})`).then((r) => {
          if (r?.ok && r.name) add("selene", `Your "no" is on chain as ${r.name}`, { href: nameHref(r.name), label: "view record ↗" });
        });
      }
    },
    [say, refresh],
  );

  /** The user's "no", signed with this browser's device key (only if it is the vault's approval key). */
  const logUserRejection = async (vault: `0x${string}`, headline: string, reason: string) => {
    try {
      const key = deviceAccount();
      if (!approvalKeyRef.current || approvalKeyRef.current.toLowerCase() !== key.address.toLowerCase()) return null;
      const info = (await fetch(`/api/reject?vault=${vault}`).then((r) => r.json())) as { contract: `0x${string}`; nonce: string; by: number };
      const { keccak256, toBytes } = await import("viem");
      const sig = await key.signTypedData({
        domain: { name: "HaloRejections", version: "1", chainId: 84532, verifyingContract: info.contract },
        types: {
          Rejection: [
            { name: "vault", type: "address" },
            { name: "headlineHash", type: "bytes32" },
            { name: "reasonHash", type: "bytes32" },
            { name: "by", type: "uint8" },
            { name: "nonce", type: "uint256" },
          ],
        },
        primaryType: "Rejection",
        message: { vault, headlineHash: keccak256(toBytes(headline)), reasonHash: keccak256(toBytes(reason)), by: info.by, nonce: BigInt(info.nonce) },
      });
      return (await fetch("/api/reject", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vault, headline, reason, sig }),
      }).then((r) => r.json())) as { ok: boolean; name?: string };
    } catch {
      return null;
    }
  };

  /** Rules / withdraw: sent from the owner's passkey wallet (the contracts only accept the owner). */
  const approveOwner = async () => {
    const a = ownerPending;
    const owner = savedOwner();
    if (!a) return;
    if (!owner) return void say("selene", "Sign in with your passkey first, then ask again.");
    setOwnerPending(null);
    add("you", "Approved (Face ID)");
    setMode("thinking");
    try {
      const hash = await sendCallsWithPasskey(owner, [a.call]);
      add("selene", a.kind === "RULES" ? "Your rules are on your Basename now." : "Sent to your wallet.", {
        href: `https://sepolia.basescan.org/tx/${hash}`,
        label: "view transaction ↗",
      });
      await say("calliope", a.kind === "RULES" ? "Done. I'll work inside your new rules." : "Done. The cash is in your wallet.");
      flash(`✓ ${a.headline}`);
      void refresh();
    } catch (e) {
      const m = (e as Error).message ?? "";
      await say(
        "selene",
        /insufficient|funds|gas/i.test(m)
          ? "Your passkey wallet needs a little Base Sepolia ETH for gas. Nothing changed."
          : `That didn't go through: ${m.slice(0, 80)}. Nothing changed.`,
      );
    } finally {
      setMode("idle");
    }
  };

  const onTap = useCallback(
    (t: Tap) => {
      if (t === "double" && pendingRef.current) return void decide(true, "double tap");
      if (t === "triple" && pendingRef.current) return void decide(false, "triple tap");
      if (t === "single") {
        if (window.speechSynthesis?.speaking) stopSpeaking();
        else if (lastSpoken.current) void say(lastSpoken.current.agent, lastSpoken.current.text);
      }
    },
    [decide, say],
  );

  const handleCommand = useCallback(
    async (text: string, by: "voice" | "handsfree" | "typed" = "typed") => {
      if (busy.current) return;
      // Voice ID: once you've enrolled, other voices can't give orders or approve.
      if (by !== "typed" && voiceIdAvailable() && savedVoiceprint()) {
        const v = verifier.current;
        setInterim("checking it's you…");
        const score = v
          ? await Promise.race([v.check(), new Promise<null>((r) => setTimeout(() => r(null), 6000))])
          : null;
        setInterim("");
        const approving = Boolean(pendingRef.current) && readDecision(text)?.kind === "approve";
        if (v && score !== null && score < MATCH) {
          // Hands-free hears the whole room: someone else talking is ignored quietly.
          if (by === "handsfree") return void setHeard(`not you: “${text}”`);
          add("you", `“${text}” (not your voice: match ${Math.round(score * 100)}%, needs ${Math.round(MATCH * 100)}%)`);
          return void say("selene", "That didn't sound like you, so I ignored it.");
        }
        if (approving && (score === null || score < MATCH)) {
          return void say(
            "selene",
            v
              ? "I couldn't hear enough to be sure it was you. Tap approve or double-tap."
              : "I can't check your voice on this device, so tap approve or double-tap.",
          );
        }
      }
      // While a proposal is waiting, phrases are read as decisions first.
      if (pendingRef.current) {
        const d = readDecision(text);
        if (d?.kind === "reject") return void decide(false, "voice");
        if (d?.kind === "approve") {
          if (d.code === pendingRef.current.code) return void decide(true, `said "confirm ${d.code}"`);
          return void say("selene", "That code doesn't match. Say confirm and the code on your screen.");
        }
      }
      busy.current = true;
      setInterim("");
      add("you", text);
      setMode("thinking");
      try {
        const res = await fetch("/api/talk", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, vault: vaultRef.current?.address, history: history.current.slice(-8) }),
        });
        const data = (await res.json()) as TalkResponse;
        setPreview(Boolean(data.preview));
        for (const turn of data.turns) await say(turn.agent, turn.text, turn.sources);
        if (data.ownerAction) {
          setOwnerPending(data.ownerAction);
          await say(
            "selene",
            savedOwner() ? "Tap approve with Face ID when you're ready." : "This needs your passkey wallet. Sign in with your passkey first.",
          );
        }
        if (data.proposal) {
          const code = newCode();
          updatePending({ ...data.proposal, code, expiresAt: Date.now() + APPROVAL_MS });
          await say(
            "selene",
            data.proposal.needsPasskey
              ? "This one is over your limit, so approve it with Face ID."
              : "To approve, double-tap, press approve, or say confirm and the code on your screen.",
          );
        }
      } catch {
        setError("Couldn't reach the agents. Check your connection.");
        setMode("idle");
      } finally {
        busy.current = false;
      }
    },
    [decide, say],
  );


  const start = async () => {
    unlockSpeech(); // must run inside the tap, before any await (iOS)
    micChannel.current?.postMessage("started"); // other HALO windows release the mic
    setError(null);
    setStarted(true);
    setMode("idle");
    const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) =>
      Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

    // Mic level (for the ring), earbud taps and wake word start side by side; none can block the others.
    // Android Chrome lets only one thing use the mic; speech recognition needs it more than the level meter.
    const oneMic = /Android/i.test(navigator.userAgent) && speechSupported();
    mic.current = oneMic ? null : new MicLevel();
    // The first time, the browser asks for the mic: wait for the answer instead of timing out after 4 s.
    let micErr = "";
    const micStart = mic.current?.start().then(
      () => true,
      (e: unknown) => {
        micErr = (e as Error)?.name || String(e);
        return false;
      },
    );
    const micOk = micStart
      ? (navigator.permissions?.query({ name: "microphone" as PermissionName }) ?? Promise.reject())
          .then((p) => p.state, () => "prompt")
          .then((st) => withTimeout(micStart, st === "granted" ? 6000 : 60000, false))
      : Promise.resolve(true);
    taps.current = new EarbudTaps(onTap);
    const tapsOk = withTimeout(taps.current.start(), 3000, false);

    if (speechSupported()) {
      rec.current = new WakeRecognizer({
        onWake: () => {
          setHeard("");
          setMode("hearing");
        },
        onInterim: (t) => {
          setHeard("");
          setInterim(t);
        },
        onHeard: (t) => setHeard(t),
        onCommand: (t, explicit) => {
          setArmed(false);
          void handleCommand(t, explicit ? "voice" : "handsfree");
        },
        onPhrase: (t) => {
          if (pendingRef.current) void handleCommand(t, "voice");
        },
        onError: (m) => setError(m),
        onMicBusy: () => {
          verifier.current?.stop();
          verifier.current = null;
          mic.current?.stop();
          mic.current = null;
        },
      });
      rec.current.handsFree = localStorage.getItem("halo.handsFree") !== "0";
      rec.current.start();
    } else {
      setError("Voice input needs Chrome, Edge or Safari. You can type below.");
    }

    const [m, t] = await Promise.all([micOk, tapsOk]);
    setEarbuds(t);
    const profile = savedVoiceprint();
    const wantVoiceId = Boolean(profile && voiceIdAvailable());
    const startVerifier = () => {
      const ctx = mic.current?.context;
      const src = mic.current?.source;
      if (!profile || !ctx || !src || verifier.current) return Boolean(verifier.current);
      verifier.current = VoiceVerifier.start(ctx, src, profile);
      setVoiceId("on");
      setError((e) => (e?.startsWith("Voice ID") ? null : e));
      return true;
    };
    if (wantVoiceId && oneMic) setVoiceId("unsupported"); // Android: the mic is reserved for speech recognition
    else if (wantVoiceId && !(m && startVerifier())) {
      setVoiceId("unsupported");
      // Slow or failed mic: start Voice ID as soon as the mic is ready, and retry once if it failed.
      void (async () => {
        if (await micStart) return void startVerifier();
        await new Promise((r) => setTimeout(r, 1500));
        if (!rec.current) return; // stopped meanwhile
        mic.current?.stop();
        mic.current = new MicLevel();
        const ok = await mic.current.start().then(
          () => true,
          (e: unknown) => {
            micErr = (e as Error)?.name || String(e);
            return false;
          },
        );
        if (ok && startVerifier()) return;
        const st = await navigator.permissions
          ?.query({ name: "microphone" as PermissionName })
          .then((p) => p.state)
          .catch(() => undefined);
        setError(
          st === "denied"
            ? "Microphone permission is blocked for this app. Allow it in the site settings, or type below."
            : `Voice ID couldn't open the mic (${micErr || "no answer"}). Voice commands still work; approve with the button.`,
        );
      })();
    }
    if (resumed.current) return; // already introduced in this session
    await say("calliope", "Hi, I'm Calliope. I find ideas and propose moves.");
    await say("selene", "And I'm Selene. I check every idea before it touches your money.");
  };

  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (pendingRef.current && Date.now() > pendingRef.current.expiresAt) {
        updatePending(null);
        add("selene", "The proposal expired, so nothing happened.");
      }
    }, 500);
    return () => clearInterval(id);
  }, [pending]);

  // Market clock line (and spoken open/close once listening has started).
  useEffect(() => {
    const upd = () => setClock(marketLine());
    queueMicrotask(upd);
    const id = setInterval(upd, 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!started) return;
    return marketAnnouncements((t) => void say("selene", t));
  }, [started, say]);

  // Loan alerts: real Morpho liquidations + LTV warnings, spoken automatically.
  useEffect(() => {
    if (!started) return;
    const poll = async () => {
      const v = vaultRef.current;
      if (!v) return;
      const q = new URLSearchParams({ vault: v.address });
      if (alertBlock.current) q.set("fromBlock", alertBlock.current);
      const r = await fetch(`/api/alerts?${q}`).then((x) => x.json()).catch(() => null);
      if (!r?.alerts) return;
      alertBlock.current = r.block;
      for (const a of r.alerts as { id: string; level: string; text: string }[]) {
        if (spokenAlerts.current.has(a.id)) continue;
        spokenAlerts.current.add(a.id);
        if ("vibrate" in navigator) navigator.vibrate?.(a.level === "danger" ? [200, 100, 200] : 120);
        await say("selene", a.text);
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 45_000);
    return () => clearInterval(id);
  }, [started, say]);

  // Only one HALO window may listen: when another window starts, this one lets go of the mic.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("halo-mic");
    ch.onmessage = (e) => {
      if (e.data !== "started" || !rec.current) return;
      rec.current.stop();
      rec.current = null;
      taps.current?.stop();
      verifier.current?.stop();
      verifier.current = null;
      mic.current?.stop();
      mic.current = null;
      stopSpeaking();
      setStarted(false);
      setError("HALO is listening in another window, so this one stopped.");
    };
    micChannel.current = ch;
    return () => ch.close();
  }, []);

  useEffect(
    () => () => {
      rec.current?.stop();
      taps.current?.stop();
      verifier.current?.stop();
      mic.current?.stop();
      stopSpeaking();
    },
    [],
  );

  const secondsLeft = pending ? Math.max(0, Math.ceil((pending.expiresAt - now) / 1000)) : 0;
  const statusText =
    mode === "hearing"
      ? "LISTENING"
      : mode === "thinking"
        ? "THINKING"
        : mode === "calliope"
          ? "CALLIOPE"
          : mode === "selene"
            ? "SELENE"
            : started
              ? "READY"
              : "HALO";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pb-6 pt-4">
      <header className="flex items-center justify-between">
        <DotText text="HALO" dot={4} gap={1} />
        <div className="flex items-center gap-2 font-mono text-xs">
          {preview && <span className="rounded-full bg-lavender px-2 py-1 text-blue">PREVIEW AGENTS</span>}
          {clock && <span className="hidden rounded-full bg-blue-50 px-2 py-1 text-blue sm:inline">{clock}</span>}
          {voiceId !== "off" && (
            <span
              className={`rounded-full px-2 py-1 ${voiceId === "on" ? "bg-blue text-white" : "border border-gray-100 text-gray-500"}`}
              title={voiceId === "unsupported" ? "Voice ID can't run here; approve with taps or buttons" : "Only your voice can give orders"}
            >
              {voiceId === "on" ? "Voice ID on" : "Voice ID: tap to approve"}
            </span>
          )}
          <span className="rounded-full border border-gray-100 px-2 py-1 text-gray-500">
            {earbuds ? "🎧 Taps on" : "🎧 Taps off"}
          </span>
          <button
            onClick={() => {
              const on = !handsFree;
              setHandsFree(on);
              localStorage.setItem("halo.handsFree", on ? "1" : "0");
              if (rec.current) rec.current.handsFree = on;
            }}
            className={`rounded-full px-2 py-1 ${handsFree ? "bg-blue text-white" : "border border-gray-100 text-gray-500"}`}
            title="Hands-free: just talk, no wake word or Talk button"
          >
            {handsFree ? "Hands-free on" : "Hands-free off"}
          </button>
        </div>
      </header>

      <section className="mt-6 flex flex-col items-center gap-3">
        <AgentBots mode={mode} getLevel={getLevel} height={240} />
        <DotText text={statusText} dot={5} gap={1.5} color={mode === "selene" ? "var(--blue-300)" : "var(--blue)"} />
        <p className="h-6 text-center text-gray-500">
          {interim
            ? `“${interim}”`
            : armed
              ? "Listening… say your command"
              : started
                ? handsFree
                  ? "Just talk. I'm listening."
                  : 'Say "Hey Calliope…" or tap Talk'
                : "Tap start, then talk to Calliope"}
        </p>
        {started && !interim && heard && (
          <p className="max-w-md truncate text-center font-mono text-xs text-gray-400">heard: “{heard}”</p>
        )}
        {started && (
          <button
            onClick={() => {
              stopSpeaking();
              rec.current?.arm(10000);
              setArmed(true);
              setHeard("");
              setMode("hearing");
              setTimeout(() => setArmed(false), 10000);
            }}
            className="h-10 rounded-full border border-blue px-6 font-mono text-sm text-blue hover:bg-blue-50"
          >
            {armed ? "Listening…" : "Talk"}
          </button>
        )}
        {!started && (
          <button
            onClick={start}
            className="mt-2 h-14 rounded-full bg-blue px-10 text-lg font-medium text-white transition-colors hover:bg-blue-press"
          >
            Start listening
          </button>
        )}
        {!started && <VoiceSetup />}
        {clock && <p className="font-mono text-xs text-gray-500 sm:hidden">{clock}</p>}
        {error && <p className="text-center text-sm text-danger">{error}</p>}
      </section>

      <div className="mt-6">
        {vault ? (
          <VaultPanel
            saved={vault}
            view={view}
            onReset={() => {
              saveVault(null);
              vaultRef.current = null;
              setVault(null);
              setView(null);
            }}
          />
        ) : (
          <Onboard
            onDone={(v) => {
              vaultRef.current = v;
              setVault(v);
              void refresh();
              flash(`✓ ${v.name} is yours`);
            }}
          />
        )}
      </div>

      <section aria-live="polite" className="mt-6 flex flex-1 flex-col gap-2">
        {msgs.map((m) => (
          <div
            key={m.id}
            className={
              m.who === "calliope"
                ? "max-w-[85%] self-start rounded-3xl rounded-tl-md bg-blue px-4 py-3 text-white"
                : m.who === "selene"
                  ? "ml-6 max-w-[85%] self-start rounded-3xl rounded-tl-md bg-lavender px-4 py-3 text-blue"
                  : "max-w-[80%] self-end rounded-3xl rounded-tr-md bg-gray-100 px-4 py-3 text-ink"
            }
          >
            <span className="mr-2 font-mono text-[11px] uppercase opacity-70">
              {m.who === "you" ? "You" : m.who}
            </span>
            {m.text}
            {m.link && (
              <a
                href={m.link.href}
                target="_blank"
                rel="noreferrer"
                className="ml-2 underline"
                onClick={(e) => {
                  // HALO pages open inside this window: a new app window would take the mic.
                  if (m.link!.href.startsWith("/")) {
                    e.preventDefault();
                    setViewer(m.link!.href);
                  }
                }}
              >
                {m.link.label}
              </a>
            )}
            {m.sources && m.sources.length > 0 && (
              <ol className="mt-3 flex flex-col gap-1 border-t border-blue/15 pt-2 text-[13px]">
                <li className="font-mono text-[10px] uppercase tracking-widest opacity-70">Sources</li>
                {m.sources.map((s, i) => (
                  <li key={s.url} className="min-w-0">
                    <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-blue/40 underline-offset-2">
                      {i + 1}. {s.title}
                    </a>
                    <span className="ml-1 font-mono text-[10px] opacity-60">{new URL(s.url).hostname.replace(/^www\./, "")}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </section>

      {viewer && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <span className="font-mono text-xs text-ink/70">Decision record · still listening</span>
            <button onClick={() => setViewer(null)} className="rounded-full bg-blue px-4 py-2 font-mono text-xs text-white">
              Back to HALO
            </button>
          </div>
          <iframe src={viewer} title="Decision record" className="w-full flex-1 border-0" />
        </div>
      )}

      {ownerPending && (
        <section className="sticky bottom-3 mt-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-[0_8px_30px_rgba(0,0,255,0.08)]">
          <div className="font-mono text-xs text-gray-500">
            {ownerPending.kind === "RULES" ? "YOUR RULES · written to your Basename" : "WITHDRAW · to your own wallet"} · Face ID
          </div>
          <div className="mt-3">
            <DotText text={ownerPending.headline} dot={5} gap={1.5} />
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-1 font-mono text-xs sm:grid-cols-3">
            {ownerPending.facts.map((f) => (
              <div key={f.label} className="rounded-xl bg-blue-50 px-3 py-2">
                <dt className="text-gray-500">{f.label}</dt>
                <dd className="text-blue">{f.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              onClick={() => void approveOwner()}
              className="h-14 rounded-full bg-blue text-lg font-medium text-white hover:bg-blue-press"
            >
              ✓ Approve with Face ID
            </button>
            <button
              onClick={() => {
                setOwnerPending(null);
                add("you", "Rejected");
              }}
              className="h-14 rounded-full bg-gray-100 text-lg font-medium text-ink hover:bg-lavender"
            >
              ✕ Cancel
            </button>
          </div>
        </section>
      )}

      {pending && (
        <section className="sticky bottom-3 mt-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-[0_8px_30px_rgba(0,0,255,0.08)]">
          <div className="flex items-center justify-between font-mono text-xs text-gray-500">
            <span>PROPOSAL · Selene {pending.verdict === "AMEND" ? "amended" : "agrees"}</span>
            <span>{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</span>
          </div>
          <div className="mt-3">
            <DotText text={pending.headline} dot={5} gap={1.5} />
          </div>
          <p className="mt-3 text-sm text-ink">{pending.reason}</p>
          <dl className="mt-3 grid grid-cols-1 gap-1 font-mono text-xs sm:grid-cols-3">
            {pending.facts.map((f) => (
              <div key={f.label} className="rounded-xl bg-blue-50 px-3 py-2">
                <dt className="text-gray-500">{f.label}</dt>
                <dd className="text-blue">{f.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-center text-sm text-gray-500">
            Double-tap, or say <span className="font-semibold text-blue">“confirm {pending.code}”</span>
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              onClick={() => decide(true, "button")}
              className="h-14 rounded-full bg-blue text-lg font-medium text-white hover:bg-blue-press"
            >
              ✓ Approve
            </button>
            <button
              onClick={() => decide(false, "button")}
              className="h-14 rounded-full bg-gray-100 text-lg font-medium text-ink hover:bg-lavender"
            >
              ✕ Reject
            </button>
          </div>
        </section>
      )}

      {started && (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) void handleCommand(typed.trim());
            setTyped("");
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Or type to Calliope…"
            className="h-12 flex-1 rounded-full border border-gray-100 px-5 outline-none focus:border-blue"
          />
          <button className="h-12 rounded-full bg-blue px-5 text-white">Send</button>
        </form>
      )}

      {toast && (
        <div className="fixed inset-x-0 bottom-6 mx-auto w-fit rounded-full bg-ink px-5 py-3 text-sm text-white">
          {toast}
        </div>
      )}
    </div>
  );
}
