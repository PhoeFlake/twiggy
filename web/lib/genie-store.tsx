/**
 * Persistent Genie chat store mounted at the app root.
 * Why it exists: Keeps Genie's conversation history, live MCP activity trace,
 * pending approval, live order tracking, and in-flight SSE stream intact when
 * the user switches between Home, Genie, Orders, and Account tabs.
 */

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ApiError, streamGenieChat, streamOrderStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ApprovalRequiredPayload, GenieStep, Order } from "@/lib/types";

export interface GenieChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface SendOpts {
  approve?: boolean;
  confirmationId?: string;
  ackCode?: string | null;
  paymentMode?: "pay_now" | "pay_on_delivery";
  paymentMethod?: string | null;
}

interface GenieContextValue {
  conversationId: string | null;
  messages: GenieChatMsg[];
  steps: GenieStep[];
  approval: ApprovalRequiredPayload | null;
  liveOrder: Order | null;
  streaming: boolean;
  error: string | null;
  canRetry: boolean;
  voiceOutput: boolean;
  setVoiceOutput: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  sendMessage: (text: string, opts?: SendOpts) => Promise<void>;
  retryLast: () => Promise<void>;
  resetChat: () => void;
}

const GenieContext = createContext<GenieContextValue | null>(null);

export function GenieProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const prevUserIdRef = useRef<string | null>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<GenieChatMsg[]>([]);
  const [steps, setSteps] = useState<GenieStep[]>([]);
  const [approval, setApproval] = useState<ApprovalRequiredPayload | null>(null);
  const [liveOrder, setLiveOrder] = useState<Order | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);

  const lastFailedRef = useRef<{ text: string; opts?: SendOpts } | null>(null);
  const voiceOutputRef = useRef(voiceOutput);
  voiceOutputRef.current = voiceOutput;

  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;

  const resetChat = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setSteps([]);
    setApproval(null);
    setLiveOrder(null);
    setError(null);
    setCanRetry(false);
    lastFailedRef.current = null;
    setStreaming(false);
  }, []);

  // Only reset Genie if the logged-in user changes or logs out
  useEffect(() => {
    const nextId = user?.id ?? null;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextId) {
      resetChat();
    }
    prevUserIdRef.current = nextId;
  }, [user?.id, resetChat]);

  // Keep live order status streaming even while browsing other tabs
  useEffect(() => {
    if (!liveOrder || liveOrder.status === "DELIVERED" || liveOrder.status === "CANCELLED") {
      return;
    }
    const ctrl = new AbortController();
    streamOrderStatus(liveOrder.id, (updated) => setLiveOrder(updated), ctrl.signal).catch(
      () => {},
    );
    return () => ctrl.abort();
  }, [liveOrder?.id, liveOrder?.status]);

  const speakText = useCallback((text: string) => {
    if (!voiceOutputRef.current || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  }, []);

  const sendMessage = useCallback(
    async (text: string, opts?: SendOpts & { _isRetry?: boolean }) => {
      const trimmed = text.trim();
      if (!trimmed && !opts?.approve) return;
      setError(null);
      setCanRetry(false);
      setStreaming(true);
      setLiveOrder(null);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now()}`;
      const userDisplayText = opts?.approve
        ? opts.paymentMode === "pay_now"
          ? `Paid via ${opts.paymentMethod || "Razorpay"} — place order`
          : "Pay on delivery — place order"
        : trimmed;
      setMessages((prev) =>
        opts?._isRetry
          ? [...prev, { id: assistantMsgId, role: "assistant", text: "" }]
          : [
              ...prev,
              { id: userMsgId, role: "user", text: userDisplayText },
              { id: assistantMsgId, role: "assistant", text: "" },
            ],
      );
      if (!opts?.approve) {
        setSteps([]);
        setApproval(null);
      }

      let fullAssistantReply = "";
      try {
        await streamGenieChat(
          {
            message: trimmed || "yes",
            conversation_id: conversationIdRef.current,
            approve: opts?.approve,
            confirmation_id: opts?.confirmationId,
            high_value_ack_code: opts?.ackCode,
            payment_mode: opts?.paymentMode,
            payment_method: opts?.paymentMethod,
          },
          {
            onStep: (step) => setSteps((prev) => [...prev, step]),
            onDelta: (chunk) => {
              fullAssistantReply += chunk;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, text: m.text + chunk } : m)),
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
          },
        );
        if (!fullAssistantReply.trim()) {
          lastFailedRef.current = { text, opts };
          setCanRetry(true);
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          setError("Genie didn't respond in time. Tap Try again to retry.");
        } else {
          lastFailedRef.current = null;
        }
      } catch (err) {
        lastFailedRef.current = { text, opts };
        setCanRetry(true);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setError(err instanceof ApiError ? err.message : "Could not reach Genie right now.");
      } finally {
        setStreaming(false);
      }
    },
    [queryClient, speakText],
  );

  const retryLast = useCallback(async () => {
    const failed = lastFailedRef.current;
    if (!failed || streaming) return;
    await sendMessage(failed.text, { ...failed.opts, _isRetry: true });
  }, [sendMessage, streaming]);

  return (
    <GenieContext.Provider
      value={{
        conversationId,
        messages,
        steps,
        approval,
        liveOrder,
        streaming,
        error,
        canRetry,
        voiceOutput,
        setVoiceOutput,
        setError,
        sendMessage,
        retryLast,
        resetChat,
      }}
    >
      {children}
    </GenieContext.Provider>
  );
}

export function useGenie() {
  const ctx = useContext(GenieContext);
  if (!ctx) throw new Error("useGenie must be used inside GenieProvider");
  return ctx;
}
