"use client";

import { useEffect, useRef, useState } from "react";
import { ENROLL_PHRASES, forgetVoiceprint, savedVoiceprint, voiceIdAvailable, VoiceEnroller, warmVoiceModel } from "@/lib/voice/voiceprint";

const PHRASES = [
  "Hey Calliope, buy ten cents of Apple and check it against my rules.",
  "Selene, how is my loan doing today, and what did I buy last week?",
  "My vault, my voice. Nothing moves unless I say so.",
];
const MAX_SECONDS = 7;

type Step = "idle" | "opening" | "ready" | "recording" | "learning" | "done" | "error";

/** "Add your voice": read three phrases so Calliope and Selene only take orders from you. */
export function VoiceSetup() {
  const [enrolled, setEnrolled] = useState(false);
  const [supported, setSupported] = useState(false); // known only in the browser
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [i, setI] = useState(0);
  const [pct, setPct] = useState(0);
  const [left, setLeft] = useState(MAX_SECONDS);
  const [msg, setMsg] = useState<string | null>(null);
  const [model, setModel] = useState(0); // model download %
  const enroller = useRef<VoiceEnroller | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSupported(voiceIdAvailable());
      setEnrolled(Boolean(savedVoiceprint()));
    });
    return () => {
      if (timer.current) clearInterval(timer.current);
      void enroller.current?.close();
    };
  }, []);

  const begin = async () => {
    setOpen(true);
    setStep("opening");
    setMsg(null);
    setI(0);
    setPct(0);
    const e = new VoiceEnroller();
    enroller.current = e;
    warmVoiceModel((p) => setModel(Math.round(p)));
    try {
      await e.open();
      setStep("ready");
    } catch {
      setStep("error");
      setMsg("Couldn't start Voice ID. Allow the microphone and try again.");
      void e.close();
    }
  };

  const stop = async () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const e = enroller.current;
    if (!e) return;
    setStep("learning");
    try {
      const done = await e.finish();
      setPct((done / ENROLL_PHRASES) * 100);
      if (done >= ENROLL_PHRASES) {
        e.save();
        await e.close();
        enroller.current = null;
        setEnrolled(true);
        setStep("done");
        return;
      }
      setI(done);
      setStep("ready");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "That didn't work. Try that phrase again.");
      setStep("ready");
    }
  };

  const record = () => {
    enroller.current?.record();
    setMsg(null);
    setStep("recording");
    setLeft(MAX_SECONDS);
    const started = Date.now();
    timer.current = setInterval(() => {
      const l = MAX_SECONDS - Math.floor((Date.now() - started) / 1000);
      setLeft(l);
      if (l <= 0) void stop();
    }, 250);
  };

  const cancel = () => {
    if (timer.current) clearInterval(timer.current);
    void enroller.current?.close();
    enroller.current = null;
    setOpen(false);
    setStep("idle");
  };

  if (!supported) return null;
  if (!open) {
    return enrolled ? (
      <p className="font-mono text-xs text-gray-500">
        Voice ID is set: only your voice can give orders.{" "}
        <button className="underline" onClick={begin}>
          Re-record
        </button>{" "}
        ·{" "}
        <button
          className="underline"
          onClick={() => {
            forgetVoiceprint();
            setEnrolled(false);
          }}
        >
          Remove
        </button>
      </p>
    ) : (
      <button onClick={begin} className="font-mono text-xs text-blue underline underline-offset-4">
        Add your voice, so only you can give orders →
      </button>
    );
  }

  return (
    <div className="mt-2 w-full rounded-3xl border border-gray-100 bg-white p-5 text-left">
      <div className="flex items-center justify-between font-mono text-xs text-gray-500">
        <span className="text-blue">VOICE ID</span>
        <button onClick={cancel} className="underline">
          {step === "done" ? "Close" : "Cancel"}
        </button>
      </div>

      {step === "done" ? (
        <p className="mt-3 text-gray-900">
          Done. Calliope and Selene now know your voice. Other voices can&apos;t give orders or approve with
          &ldquo;confirm&rdquo;. Your voiceprint stays on this device.
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm text-gray-500">
            Read each phrase in your normal voice, somewhere quiet. Phrase {i + 1} of {ENROLL_PHRASES}.
          </p>
          <p className="mt-3 text-lg text-gray-900">&ldquo;{PHRASES[i]}&rdquo;</p>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-blue-50">
            <div className="h-full bg-blue transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 flex items-center gap-3">
            {step === "recording" ? (
              <button onClick={() => void stop()} className="h-11 rounded-full bg-danger px-6 text-white">
                Done ({left}s)
              </button>
            ) : (
              <button
                onClick={record}
                disabled={step !== "ready" || (model < 100 && i > 0)}
                className="h-11 rounded-full bg-blue px-6 text-white disabled:opacity-40"
              >
                {step === "opening" ? "Opening mic…" : step === "learning" ? "Learning…" : "Record"}
              </button>
            )}
            <span className="font-mono text-xs text-gray-500">
              {model < 100 ? `Loading voice model ${model}% (once, stays on this device)` : `${Math.round(pct)}% learned`}
            </span>
          </div>
        </>
      )}
      {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
    </div>
  );
}
