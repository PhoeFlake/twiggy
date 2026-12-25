/**
 * Screen 8: Genie AI ordering screen (mobile full-screen 4-mood + desktop 3-column).
 * Why it exists: Streams replies from POST /api/genie/chat, switches mood
 * visuals (Checking / Blocked / Ready? / Tracking), renders the auditable
 * ActivityTrace from real MCP events, shows a live cart panel, and enforces
 * explicit human approval (including two-step confirmation above ₹2,000).
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mic, MicOff, Send, ShoppingBag, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActivityTrace } from "@/components/ActivityTrace";
import { AppShell } from "@/components/AppShell";
import { GenieFace, type GenieMood } from "@/components/GenieFace";
import { ErrorBanner, SkeletonCard } from "@/components/Indicators";
import { StatusTimeline } from "@/components/StatusTimeline";
import { ApiError, api, streamGenieChat, streamOrderStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ApprovalRequiredPayload, CartView, GenieStep, Order } from "@/lib/types";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const QUICK_PROMPTS = [
  "Order something spicy under 300 in 30 mins",
  "Get me a light lunch within budget",
  "Kuch spicy veg do, 300 ke andar",
] as const;

export default function GeniePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading } = useAuth();

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [steps, setSteps] = useState<GenieStep[]>([]);
  const [approval, setApproval] = useState<ApprovalRequiredPayload | null>(null);
  const [liveOrder, setLiveOrder] = useState<Order | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const autoSentRef = useRef(false);

  const speakText = (text: string) => {
    if (!voiceOutput || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  };

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is not supported in this browser.");
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
      onresult: (ev: { results: { 0: { 0: { transcript: string } } } }) => void;
      start: () => void;
    };
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setInput(spoken);
        sendMessage(spoken);
      }
    };
    rec.start();
  };

  useEffect(() => {
    if (!isLoading && !user) router.replace("/login");
  }, [user, isLoading, router]);

  // Auto-send query handed off from Search "Ask Genie instead" (`/genie?q=...`)
  useEffect(() => {
    if (!user || autoSentRef.current || typeof window === "undefined") return;
    const initialQ = new URLSearchParams(window.location.search).get("q");
    if (initialQ && initialQ.trim()) {
      autoSentRef.current = true;
      sendMessage(initialQ.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const { data: cart } = useQuery<CartView>({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  // Live order SSE tracking inside Genie once an order is placed
  useEffect(() => {
    if (!liveOrder || liveOrder.status === "DELIVERED" || liveOrder.status === "CANCELLED") {
      return;
    }
    const ctrl = new AbortController();
    streamOrderStatus(
      liveOrder.id,
      (updated) => setLiveOrder(updated),
      ctrl.signal
    ).catch(() => {});
    return () => ctrl.abort();
  }, [liveOrder?.id, liveOrder?.status]);

  const hasBlocked = steps.some((s) => s.status === "blocked");
  const mood: GenieMood = liveOrder
    ? "tracking"
    : streaming
      ? "checking"
      : approval
        ? "ready"
        : hasBlocked
          ? "blocked"
          : "checking";

  const sendMessage = async (
    text: string,
    opts?: { approve?: boolean; confirmationId?: string; ackCode?: string | null }
  ) => {
    const trimmed = text.trim();
    if (!trimmed && !opts?.approve) return;
    setError(null);
    setStreaming(true);
    setLiveOrder(null);

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", text: trimmed || "Yes, place order" },
      { id: assistantMsgId, role: "assistant", text: "" },
    ]);
    if (!opts?.approve) {
      setSteps([]);
      setApproval(null);
    }

    let fullAssistantReply = "";
    try {
      await streamGenieChat(
        {
          message: trimmed || "yes",
          conversation_id: conversationId,
          approve: opts?.approve,
          confirmation_id: opts?.confirmationId,
          high_value_ack_code: opts?.ackCode,
        },
        {
          onStep: (step) => setSteps((prev) => [...prev, step]),
          onDelta: (chunk) => {
            fullAssistantReply += chunk;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: m.text + chunk } : m))
            );
          },
          onCart: (freshCart) => queryClient.setQueryData(["cart"], freshCart),
          onApprovalRequired: (payload) => setApproval(payload),
          onOrder: (order) => {
            setLiveOrder(order);
            setApproval(null);
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.invalidateQueries({ queryKey: ["cart"] });
          },
          onDone: (done) => {
            if (done.conversation_id) setConversationId(done.conversation_id);
            if (fullAssistantReply.trim()) speakText(fullAssistantReply.trim());
          },
        }
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach Genie.");
    } finally {
      setStreaming(false);
    }
  };

  if (isLoading || !user) {
    return (
      <AppShell wideDesktop hideCartBar>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
  const blockedStep = [...steps].reverse().find((s) => s.status === "blocked");

  return (
    <AppShell wideDesktop hideCartBar>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN (Desktop) / PRIMARY VIEW (Mobile): Mood header + Chat + Input */}
        <section className="flex flex-col gap-3 lg:col-span-5">
          <GenieFace
            mood={mood}
            subtitleOverride={
              liveOrder
                ? `${liveOrder.restaurant_name} • ${liveOrder.status} (~${liveOrder.eta_remaining_minutes} min)`
                : blockedStep && mood === "blocked"
                  ? blockedStep.label
                  : undefined
            }
          />

          {/* Blocked recovery CTA */}
          {mood === "blocked" && !streaming ? (
            <div className="rounded-[18px] bg-[var(--coral)]/45 p-4 text-xs text-[var(--ink)]">
              <p className="font-extrabold text-[var(--coral-ink)]">
                {blockedStep?.label || "Blocked by your profile safety rules."}
              </p>
              <button
                type="button"
                onClick={() => sendMessage("Show me a safe alternative that fits my profile")}
                className="mt-2.5 min-h-[42px] rounded-full bg-[var(--rust)] px-4 text-xs font-extrabold text-white"
              >
                Show a safe option
              </button>
            </div>
          ) : null}

          {/* Ready? Approval card */}
          {approval && !liveOrder ? (
            <div className="rounded-[20px] bg-[var(--sage-soft)] p-4 text-[var(--ink)] shadow-sm">
              <p className="text-xs font-extrabold uppercase tracking-wide">
                {approval.high_value
                  ? "High-value order (>₹2,000) — double check"
                  : "Ready for your approval"}
              </p>
              <p className="mt-1 text-sm font-extrabold">{approval.summary}</p>
              <p className="mt-0.5 text-xs font-semibold">
                Total: ₹{approval.total} • ETA ~{approval.eta} min
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={streaming}
                  onClick={() =>
                    sendMessage("yes", {
                      approve: true,
                      confirmationId: approval.confirmation_id,
                      ackCode: approval.high_value_prompted ? approval.ack_code : undefined,
                    })
                  }
                  className="min-h-[44px] flex-1 rounded-full bg-[var(--rust)] px-4 text-xs font-extrabold text-white disabled:opacity-40"
                >
                  {approval.high_value && approval.high_value_prompted
                    ? `Yes, I'm sure — order for ₹${approval.total}`
                    : `Yes, order for ₹${approval.total}`}
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.focus()}
                  className="min-h-[44px] rounded-full bg-white px-4 text-xs font-extrabold text-[var(--ink)]"
                >
                  Change something
                </button>
              </div>
            </div>
          ) : null}

          {/* Live tracking timeline inside Genie */}
          {liveOrder ? (
            <div className="space-y-2">
              <StatusTimeline status={liveOrder.status} timeline={liveOrder.timeline} />
              <Link
                href={`/orders/${liveOrder.id}`}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[var(--ink)] text-xs font-extrabold text-white"
              >
                Open full live tracker →
              </Link>
            </div>
          ) : null}

          {/* Conversation messages */}
          <div className="space-y-2.5 rounded-[22px] bg-white p-4 shadow-sm">
            {messages.length === 0 ? (
              <div>
                <p className="text-sm font-extrabold text-[var(--ink)]">
                  Hi {user.name.split(" ")[0]}, what can I order for you in {user.profile.city}?
                </p>
                <p className="mt-1 text-xs text-[var(--ink-2)]">
                  Active guardrails: {user.profile.diet}
                  {user.profile.allergens.length > 0
                    ? `, no ${user.profile.allergens.join(", ")}`
                    : ""}
                  , budget ₹{user.profile.default_budget ?? 500}.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="min-h-[40px] rounded-full bg-[var(--peach)] px-3.5 py-2 text-left text-xs font-semibold text-[var(--ink)]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-[16px] px-3.5 py-2.5 text-sm ${
                      m.role === "user"
                        ? "ml-8 bg-[var(--peach)] font-semibold text-[var(--ink)]"
                        : "mr-6 bg-[var(--bg)] text-[var(--ink)]"
                    }`}
                  >
                    {m.text || (streaming ? "Thinking..." : "")}
                  </div>
                ))}
              </div>
            )}

            {lastUserMsg ? (
              <p className="border-t border-black/10 pt-2 text-[11px] text-[var(--ink-2)]">
                Last message: <span className="font-semibold">{lastUserMsg.text}</span>
              </p>
            ) : null}

            {error ? <ErrorBanner message={error} /> : null}

            {/* Message input + Web Speech Voice I/O */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = input;
                setInput("");
                sendMessage(val);
              }}
              className="flex items-center gap-2 pt-1"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                disabled={streaming}
                aria-label="Voice input"
                className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full ${
                  listening
                    ? "bg-[var(--coral)] text-[var(--coral-ink)]"
                    : "bg-[var(--peach)] text-[var(--ink)]"
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie (English, Hinglish, or mic)..."
                disabled={streaming}
                className="min-h-[46px] flex-1 rounded-full border border-black/15 bg-[var(--bg)] px-4 text-sm text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={() => setVoiceOutput((v) => !v)}
                aria-label={voiceOutput ? "Mute Genie voice" : "Enable Genie voice replies"}
                className={`flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full ${
                  voiceOutput
                    ? "bg-[var(--sage-soft)] text-[var(--ink)]"
                    : "bg-[var(--bg)] text-[var(--ink-2)]"
                }`}
              >
                {voiceOutput ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                aria-label="Send message"
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[var(--rust)] text-white disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </section>

        {/* MIDDLE COLUMN (Desktop): Real-time Activity Trace */}
        <section className="lg:col-span-4">
          <ActivityTrace
            steps={steps}
            hasApproval={Boolean(approval)}
            hasOrder={Boolean(liveOrder)}
          />
          <Link
            href="/activity"
            className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-white text-xs font-extrabold text-[var(--ink)] shadow-sm"
          >
            View full MCP activity history →
          </Link>
        </section>

        {/* RIGHT COLUMN (Desktop): Live Cart Panel */}
        <aside className="lg:col-span-3">
          <div className="rounded-[20px] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--ink)]">
                <ShoppingBag className="h-4 w-4 text-[var(--rust)]" />
                Live cart
              </h3>
              {cart && cart.items.length > 0 ? (
                <Link href="/cart" className="text-xs font-extrabold text-[var(--rust)]">
                  Checkout →
                </Link>
              ) : null}
            </div>

            {!cart || cart.items.length === 0 ? (
              <p className="mt-2.5 text-xs text-[var(--ink-2)]">
                Items Genie adds will appear here live with server-verified prices.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                <p className="text-xs font-extrabold text-[var(--ink)]">
                  {cart.restaurant?.name} • ~{cart.eta_minutes} min
                </p>
                {cart.items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="flex items-center justify-between rounded-[12px] bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-semibold">
                      {item.quantity}× {item.name}
                    </span>
                    <span className="shrink-0 font-extrabold">₹{item.line_total}</span>
                  </div>
                ))}
                <div className="border-t border-black/10 pt-2 text-xs">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>Delivery</span>
                    <span>₹{cart.delivery_fee}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-sm font-extrabold text-[var(--ink)]">
                    <span>Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
