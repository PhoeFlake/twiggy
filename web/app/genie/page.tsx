/**
 * Screen 8: Genie AI ordering screen.
 * Why it exists: Below 1024px renders a single full-height (h-dvh) column with
 * compact mood header (including mute toggle), one-row horizontal step strip
 * opening the Activity trace bottom sheet, scrolling chat area, cart bar
 * opening the Live cart bottom sheet, and bottom-pinned composer padded for
 * safe-area + floating TabBar. At >= 1024px keeps the 3-column desktop grid
 * using minmax(0, ...) and min-w-0 to prevent any horizontal overflow.
 */

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronUp,
  Mic,
  MicOff,
  Send,
  ShoppingBag,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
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
  const [activeSheet, setActiveSheet] = useState<"trace" | "cart" | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoSentRef = useRef(false);

  // Track mobile virtual keyboard so composer removes TabBar clearance when TabBar hides
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onResize = () => setKeyboardOpen(vv.height < window.innerHeight * 0.74);
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  // Close bottom sheet on Escape
  useEffect(() => {
    if (!activeSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveSheet(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSheet]);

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

  useEffect(() => {
    if (!user || autoSentRef.current || typeof window === "undefined") return;
    const initialQ = new URLSearchParams(window.location.search).get("q");
    if (initialQ && initialQ.trim()) {
      autoSentRef.current = true;
      sendMessage(initialQ.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, approval, liveOrder]);

  const { data: cart } = useQuery<CartView>({
    queryKey: ["cart"],
    queryFn: () => api.getCart(),
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (!liveOrder || liveOrder.status === "DELIVERED" || liveOrder.status === "CANCELLED") {
      return;
    }
    const ctrl = new AbortController();
    streamOrderStatus(liveOrder.id, (updated) => setLiveOrder(updated), ctrl.signal).catch(
      () => {}
    );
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
      setError(err instanceof ApiError ? err.message : "Could not reach Genie right now.");
    } finally {
      setStreaming(false);
    }
  };

  if (isLoading || !user) {
    return (
      <AppShell wideDesktop hideCartBar fullHeightMobile>
        <SkeletonCard rows={3} />
      </AppShell>
    );
  }

  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
  const blockedStep = [...steps].reverse().find((s) => s.status === "blocked");
  const latestStep = steps[steps.length - 1];
  const cartItemCount = cart?.items?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const cartPanelBody = (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-extrabold text-[var(--ink)]">
          <ShoppingBag className="h-4 w-4 shrink-0 text-[var(--rust)]" />
          <span className="truncate">Live cart</span>
        </h3>
        {cart && cart.items.length > 0 ? (
          <Link href="/cart" className="shrink-0 text-xs font-extrabold text-[var(--rust)]">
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
          <p className="truncate text-xs font-extrabold text-[var(--ink)]">
            {cart.restaurant?.name} • ~{cart.eta_minutes} min
          </p>
          {cart.items.map((item) => (
            <div
              key={item.dish_id}
              className="flex min-w-0 items-center justify-between gap-2 rounded-[12px] bg-[var(--bg)] px-3 py-2 text-xs"
            >
              <span className="min-w-0 flex-1 truncate font-semibold">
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
  );

  return (
    <AppShell wideDesktop hideCartBar fullHeightMobile>
      <div className="flex h-full min-w-0 flex-col lg:grid lg:h-auto lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)] lg:gap-4">
        {/* LEFT COLUMN (Desktop) / FULL-HEIGHT COLUMN (Mobile < 1024px) */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 lg:flex-none lg:gap-3">
          {/* Compact Mood Header (includes mute button on < 1024px) */}
          <div className="shrink-0">
            <GenieFace
              mood={mood}
              compact
              subtitleOverride={
                liveOrder
                  ? `${liveOrder.restaurant_name} • ${liveOrder.status} (~${liveOrder.eta_remaining_minutes} min)`
                  : blockedStep && mood === "blocked"
                    ? blockedStep.label
                    : undefined
              }
              headerAction={
                <button
                  type="button"
                  onClick={() => setVoiceOutput((v) => !v)}
                  aria-label={voiceOutput ? "Mute Genie voice" : "Enable Genie voice replies"}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/70 text-[var(--ink)] lg:hidden"
                >
                  {voiceOutput ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>
              }
            />
          </div>

          {/* One-row horizontal step strip (< 1024px) -> opens Activity trace bottom sheet */}
          <button
            type="button"
            data-testid="step-strip"
            onClick={() => setActiveSheet("trace")}
            className="flex min-h-[40px] w-full min-w-0 shrink-0 items-center justify-between gap-2 rounded-full bg-white px-3.5 py-1.5 text-left shadow-sm lg:hidden"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto whitespace-nowrap">
              <span
                style={{
                  backgroundColor: hasBlocked
                    ? "var(--coral)"
                    : steps.length > 0
                      ? "var(--sage-soft)"
                      : "var(--peach)",
                  color: hasBlocked ? "var(--coral-ink)" : "var(--ink)",
                }}
                className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
              >
                {steps.length > 0 ? `${steps.length} step${steps.length > 1 ? "s" : ""}` : "Trace"}
              </span>
              <span className="min-w-0 truncate text-xs font-semibold text-[var(--ink)]">
                {latestStep
                  ? latestStep.label
                  : "Tap to view live safety & MCP tool checks"}
              </span>
            </div>
            <ChevronUp className="h-4 w-4 shrink-0 text-[var(--ink-2)]" />
          </button>

          {/* Scrolling chat area */}
          <div className="min-h-0 min-w-0 flex-1 space-y-2.5 overflow-y-auto rounded-[20px] bg-white p-3.5 shadow-sm lg:max-h-[540px] lg:flex-none lg:p-4">
            {mood === "blocked" && !streaming ? (
              <div className="rounded-[16px] bg-[var(--coral)]/45 p-3.5 text-xs text-[var(--ink)]">
                <p className="break-words font-extrabold text-[var(--coral-ink)]">
                  {blockedStep?.label || "Blocked by your profile safety rules."}
                </p>
                <button
                  type="button"
                  onClick={() => sendMessage("Show me a safe alternative that fits my profile")}
                  className="mt-2 min-h-[42px] rounded-full bg-[var(--rust)] px-4 text-xs font-extrabold text-white"
                >
                  Show a safe option
                </button>
              </div>
            ) : null}

            {approval && !liveOrder ? (
              <div className="rounded-[18px] bg-[var(--sage-soft)] p-3.5 text-[var(--ink)]">
                <p className="text-[11px] font-extrabold uppercase tracking-wide">
                  {approval.high_value
                    ? "High-value order (>₹2,000) — double check"
                    : "Ready for your approval"}
                </p>
                <p className="mt-1 break-words text-sm font-extrabold">{approval.summary}</p>
                <p className="mt-0.5 text-xs font-semibold">
                  Total: ₹{approval.total} • ETA ~{approval.eta} min
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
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

            {messages.length === 0 ? (
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[var(--ink)]">
                  Hi {user.name.split(" ")[0]}, what can I order for you in {user.profile.city}?
                </p>
                <p className="mt-1 break-words text-xs text-[var(--ink-2)]">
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
                      className="min-h-[40px] max-w-full rounded-full bg-[var(--peach)] px-3.5 py-2 text-left text-xs font-semibold text-[var(--ink)]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`min-w-0 break-words rounded-[16px] px-3.5 py-2.5 text-sm ${
                      m.role === "user"
                        ? "ml-6 bg-[var(--peach)] font-semibold text-[var(--ink)]"
                        : "mr-4 bg-[var(--bg)] text-[var(--ink)]"
                    }`}
                  >
                    {m.text || (streaming ? "Thinking..." : "")}
                  </div>
                ))}
              </div>
            )}

            {lastUserMsg ? (
              <p className="truncate border-t border-black/10 pt-2 text-[11px] text-[var(--ink-2)]">
                Last message: <span className="font-semibold">{lastUserMsg.text}</span>
              </p>
            ) : null}

            {error ? <ErrorBanner message={error} /> : null}
            <div ref={chatEndRef} />
          </div>

          {/* Cart bar above composer (< 1024px) -> opens Live cart bottom sheet */}
          <button
            type="button"
            data-testid="genie-cart-bar"
            onClick={() => setActiveSheet("cart")}
            className="flex min-h-[44px] w-full min-w-0 shrink-0 items-center justify-between gap-2 rounded-full bg-[var(--ink)] px-4 py-2 text-white shadow-sm lg:hidden"
          >
            <span className="flex min-w-0 items-center gap-2 text-xs font-extrabold">
              <ShoppingBag className="h-4 w-4 shrink-0 text-[var(--honey)]" />
              <span className="truncate">
                {cartItemCount > 0 && cart
                  ? `${cartItemCount} item${cartItemCount > 1 ? "s" : ""} • ₹${cart.total}`
                  : "Live cart (empty)"}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[11px] font-extrabold text-[var(--honey)]">
              View
              <ChevronUp className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Pinned Composer (padded for safe area + floating TabBar on < 1024px) */}
          <div
            style={{
              paddingBottom: keyboardOpen
                ? "max(8px, env(safe-area-inset-bottom))"
                : "calc(76px + env(safe-area-inset-bottom))",
            }}
            className="shrink-0 lg:!pb-0"
          >
            <form
              data-testid="genie-composer"
              onSubmit={(e) => {
                e.preventDefault();
                const val = input;
                setInput("");
                sendMessage(val);
              }}
              className="flex min-w-0 items-center gap-1.5 rounded-full bg-white p-1.5 shadow-sm"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                disabled={streaming}
                aria-label="Voice input"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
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
                placeholder="Ask Genie..."
                aria-label="Message Genie"
                disabled={streaming}
                className="min-h-[44px] min-w-0 flex-1 rounded-full bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
              />
              {/* Desktop voice toggle (hidden on mobile because it lives in the header) */}
              <button
                type="button"
                onClick={() => setVoiceOutput((v) => !v)}
                aria-label={voiceOutput ? "Mute Genie voice" : "Enable Genie voice replies"}
                className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-full lg:flex ${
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--rust)] text-white disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </section>

        {/* MIDDLE COLUMN (>= 1024px): Real-time Activity Trace */}
        <section className="hidden min-w-0 lg:block">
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

        {/* RIGHT COLUMN (>= 1024px): Live Cart Panel */}
        <aside className="hidden min-w-0 lg:block">
          <div className="rounded-[20px] bg-white p-4 shadow-sm">{cartPanelBody}</div>
        </aside>
      </div>

      {/* MOBILE BOTTOM SHEET (< 1024px): Activity Trace or Live Cart */}
      {activeSheet ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeSheet === "trace" ? "Activity trace" : "Live cart"}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40 lg:hidden"
          onClick={() => setActiveSheet(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
            className="max-h-[80dvh] w-full overflow-y-auto rounded-t-[24px] bg-[var(--bg)] p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-extrabold text-[var(--ink)]">
                {activeSheet === "trace" ? "Activity trace" : "Live cart"}
              </span>
              <button
                type="button"
                aria-label="Close sheet"
                onClick={() => setActiveSheet(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--ink)] shadow-sm"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeSheet === "trace" ? (
              <div className="space-y-3">
                <ActivityTrace
                  steps={steps}
                  hasApproval={Boolean(approval)}
                  hasOrder={Boolean(liveOrder)}
                />
                <Link
                  href="/activity"
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-white text-xs font-extrabold text-[var(--ink)] shadow-sm"
                >
                  View full MCP activity history →
                </Link>
              </div>
            ) : (
              <div className="rounded-[20px] bg-white p-4 shadow-sm">{cartPanelBody}</div>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
