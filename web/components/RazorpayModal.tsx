/**
 * Interactive Razorpay Checkout sheet contained inside the 430px mobile shell.
 * Why it exists: Lets users who choose "Pay now" in Genie or Cart select UPI,
 * Card, Netbanking, or Wallets and complete payment before placing the order.
 */

"use client";

import { Building2, CheckCircle2, CreditCard, Lock, Smartphone, Wallet, X } from "lucide-react";
import { useState } from "react";

interface RazorpayModalProps {
  open: boolean;
  amount: number;
  summary: string;
  onClose: () => void;
  onSuccess: (paymentMethod: string) => void;
}

type MethodKey = "upi" | "card" | "netbanking" | "wallet";

const UPI_APPS = ["Google Pay", "PhonePe", "Paytm", "BHIM UPI"] as const;
const BANKS = ["HDFC Bank", "ICICI Bank", "SBI", "Axis Bank"] as const;
const WALLETS = ["Amazon Pay", "Mobikwik", "Freecharge"] as const;

export function RazorpayModal({
  open,
  amount,
  summary,
  onClose,
  onSuccess,
}: RazorpayModalProps) {
  const [tab, setTab] = useState<MethodKey>("upi");
  const [selectedUpi, setSelectedUpi] = useState<string>(UPI_APPS[0]);
  const [upiId, setUpiId] = useState("");
  const [cardLast4, setCardLast4] = useState("4242");
  const [selectedBank, setSelectedBank] = useState<string>(BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState<string>(WALLETS[0]);
  const [processing, setProcessing] = useState(false);

  if (!open) return null;

  const resolveMethodLabel = (): string => {
    if (tab === "upi") {
      return upiId.trim() ? `UPI (${upiId.trim()})` : `UPI (${selectedUpi})`;
    }
    if (tab === "card") {
      const digits = cardLast4.replace(/\D/g, "").slice(-4) || "4242";
      return `Card •••• ${digits}`;
    }
    if (tab === "netbanking") {
      return `Netbanking (${selectedBank})`;
    }
    return `Wallet (${selectedWallet})`;
  };

  const handlePay = () => {
    if (processing) return;
    setProcessing(true);
    window.setTimeout(() => {
      setProcessing(false);
      onSuccess(resolveMethodLabel());
    }, 700);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Razorpay Checkout"
      onClick={onClose}
      className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col justify-end bg-black/45 px-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ marginBottom: "max(12px, env(safe-area-inset-bottom))" }}
        className="max-h-[85dvh] w-full overflow-y-auto rounded-[24px] bg-white shadow-2xl"
      >
        {/* Razorpay navy header */}
        <div className="rounded-t-[24px] bg-[#072654] px-4 py-4 text-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#3395FF] text-[11px] font-black text-white">
                  R
                </span>
                <span className="text-xs font-extrabold tracking-wide text-[#9CC7FF]">
                  Razorpay Checkout
                </span>
              </div>
              <p className="mt-1 text-lg font-extrabold">Twiggy • ₹{amount}</p>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-white/75">{summary}</p>
            </div>
            <button
              type="button"
              aria-label="Close payment"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-[#9BD16B]">
            <CheckCircle2 className="h-3 w-3" />
            Razorpay Trusted Business
          </div>
        </div>

        {/* Payment method tabs */}
        <div className="p-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--ink-2)]">
            All payment options
          </p>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {(
              [
                { key: "upi", label: "UPI", Icon: Smartphone },
                { key: "card", label: "Card", Icon: CreditCard },
                { key: "netbanking", label: "Bank", Icon: Building2 },
                { key: "wallet", label: "Wallet", Icon: Wallet },
              ] as const
            ).map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center gap-1 rounded-[14px] border px-2 py-2.5 text-[11px] font-extrabold transition-colors ${
                  tab === key
                    ? "border-[#072654] bg-[#072654]/8 text-[#072654]"
                    : "border-black/10 bg-[var(--bg)]/60 text-[var(--ink-2)]"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {/* Active method body */}
          <div className="mt-3.5 rounded-[16px] border border-black/10 bg-[var(--bg)]/50 p-3.5">
            {tab === "upi" ? (
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-[var(--ink)]">Pay using UPI app</p>
                <div className="grid grid-cols-2 gap-2">
                  {UPI_APPS.map((app) => (
                    <button
                      key={app}
                      type="button"
                      onClick={() => {
                        setSelectedUpi(app);
                        setUpiId("");
                      }}
                      className={`min-h-[40px] rounded-[12px] border px-3 text-left text-xs font-bold ${
                        selectedUpi === app && !upiId
                          ? "border-[#3395FF] bg-white text-[#072654] shadow-xs"
                          : "border-black/10 bg-white/70 text-[var(--ink)]"
                      }`}
                    >
                      {app}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--ink-2)]">
                    Or enter UPI ID
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="name@okhdfcbank"
                    className="mt-1 min-h-[40px] w-full rounded-[12px] border border-black/15 bg-white px-3 text-xs text-[var(--ink)]"
                  />
                </div>
              </div>
            ) : null}

            {tab === "card" ? (
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-[var(--ink)]">Credit / Debit Card</p>
                <input
                  type="text"
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                  placeholder="Card number (e.g. 4111 1111 1111 4242)"
                  className="min-h-[40px] w-full rounded-[12px] border border-black/15 bg-white px-3 text-xs text-[var(--ink)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    defaultValue="08/29"
                    placeholder="MM/YY"
                    className="min-h-[40px] w-full rounded-[12px] border border-black/15 bg-white px-3 text-xs text-[var(--ink)]"
                  />
                  <input
                    type="password"
                    defaultValue="123"
                    placeholder="CVV"
                    className="min-h-[40px] w-full rounded-[12px] border border-black/15 bg-white px-3 text-xs text-[var(--ink)]"
                  />
                </div>
              </div>
            ) : null}

            {tab === "netbanking" ? (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[var(--ink)]">Select your bank</p>
                <div className="grid grid-cols-2 gap-2">
                  {BANKS.map((bank) => (
                    <button
                      key={bank}
                      type="button"
                      onClick={() => setSelectedBank(bank)}
                      className={`min-h-[40px] rounded-[12px] border px-3 text-left text-xs font-bold ${
                        selectedBank === bank
                          ? "border-[#3395FF] bg-white text-[#072654] shadow-xs"
                          : "border-black/10 bg-white/70 text-[var(--ink)]"
                      }`}
                    >
                      {bank}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {tab === "wallet" ? (
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-[var(--ink)]">Select wallet</p>
                <div className="grid grid-cols-3 gap-2">
                  {WALLETS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setSelectedWallet(w)}
                      className={`min-h-[40px] rounded-[12px] border px-2 text-center text-xs font-bold ${
                        selectedWallet === w
                          ? "border-[#3395FF] bg-white text-[#072654] shadow-xs"
                          : "border-black/10 bg-white/70 text-[var(--ink)]"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            disabled={processing}
            onClick={handlePay}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#072654] text-sm font-extrabold text-white transition-opacity disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {processing ? "Processing payment..." : `Pay ₹${amount} now`}
          </button>
          <p className="mt-2 text-center text-[10px] font-semibold text-[var(--ink-2)]">
            Secured by Razorpay • Instant order confirmation
          </p>
        </div>
      </div>
    </div>
  );
}
