import { useState, type MouseEvent } from "react";
import { AlertTriangle, Minus, Plus, ShoppingCart, X } from "lucide-react";
import { cn } from "../../lib/utils";
import { useValheimDataStore, cartMaxLevel, cartStep, refineSteps, isCartable } from "../../stores/valheimDataStore";
import type { ValheimItem } from "../../data/valheim-items";

/** − [n] + with a box you can type in. Clicks never reach the row behind it. */
function NumberStepper({ value, min, max, step = 1, label, prefix, onChange }: {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  prefix?: string;
  onChange: (n: number) => void;
}) {
  // What is in the box while typing; null = mirror `value`.
  const [draft, setDraft] = useState<string | null>(null);
  const button = "w-5 h-5 rounded flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60 disabled:opacity-30 disabled:pointer-events-none transition-colors";
  const commit = (raw: string) => {
    setDraft(null);
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(Math.max(1, min), n)));
  };
  return (
    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
      <button type="button" title={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} className={button}>
        <Minus className="w-3 h-3" />
      </button>
      {prefix && <span className="text-[10px] text-zinc-500">{prefix}</span>}
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={(e) => { if (draft !== null) commit(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setDraft(null);
        }}
        className="w-9 h-5 rounded bg-zinc-900/60 border border-zinc-800 text-center text-[11px] font-mono text-zinc-300 focus:outline-none focus:border-brand-500/50"
      />
      <button type="button" title={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} className={button}>
        <Plus className="w-3 h-3" />
      </button>
    </div>
  );
}

/** Quantity in the cart. Steps by what one craft makes (arrows: 20). */
export function CartQuantity({ item, quantity }: { item: ValheimItem; quantity: number }) {
  const setQuantity = useValheimDataStore((s) => s.setCartQuantity);
  return <NumberStepper value={quantity} min={0} max={9999} step={cartStep(item)} label="quantity" prefix="×" onChange={(n) => setQuantity(item.id, n)} />;
}

/** Item level. Runs past the station's max when the Forge of Potential takes the item. */
export function CartLevel({ item, level, onChange }: { item: ValheimItem; level: number; onChange: (n: number) => void }) {
  const max = cartMaxLevel(item);
  if (max <= 1) return null;
  return <NumberStepper value={level} min={1} max={max} label="level" prefix="Lv" onChange={onChange} />;
}

export function RemoveFromCart({ item, className }: { item: ValheimItem; className?: string }) {
  const remove = useValheimDataStore((s) => s.removeFromCart);
  return (
    <button
      type="button"
      title={`Remove ${item.name} and its materials from the cart`}
      aria-label="Remove from cart"
      onClick={(e) => { e.stopPropagation(); remove(item.id); }}
      className={cn("w-6 h-6 shrink-0 rounded flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors", className)}
    >
      <X className="w-3.5 h-3.5" />
    </button>
  );
}

/** One-click cart control for list rows and cards. */
export function CartQuickAdd({ item, className }: { item: ValheimItem; className?: string }) {
  const entry = useValheimDataStore((s) => s.cartItems.find((c) => c.id === item.id));
  const add = useValheimDataStore((s) => s.addToCart);
  if (!isCartable(item)) return null;
  if (!entry) {
    return (
      <button
        type="button"
        title={`Add ${item.name} to the cart`}
        aria-label="Add to cart"
        onClick={(e: MouseEvent) => { e.stopPropagation(); add(item.id); }}
        className={cn("w-7 h-6 shrink-0 rounded flex items-center justify-center text-zinc-500 hover:text-brand-400 hover:bg-brand-500/15 transition-colors", className)}
      >
        <ShoppingCart className="w-3.5 h-3.5" />
      </button>
    );
  }
  return (
    <div className={cn("flex items-center rounded-md bg-brand-500/10 border border-brand-500/20 shrink-0", className)}>
      <CartQuantity item={item} quantity={entry.quantity} />
      <RemoveFromCart item={item} />
    </div>
  );
}

const pct = (n: number) => (n > 0 && n < 0.01 ? "under 1%" : `${Math.round(n * 100)}%`);

/** Why a level past the station's max is a gamble. */
export function RefineWarning({ item, level }: { item: ValheimItem; level: number }) {
  const steps = refineSteps(item, level);
  if (steps === 0 || !item.refinement) return null;
  const { success, break: breaks } = item.refinement;
  // The game rolls success first, then break; anything left over drops a level.
  const alwaysBreaks = success !== undefined && breaks !== undefined && success + breaks >= 1;
  return (
    <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
      <span>
        <strong className="text-amber-300">It may break.</strong>{" "}
        Level {item.maxQuality} is the safe max. Level {level} needs {steps} {item.refinement.name}{steps === 1 ? "" : "s"} at the Forge of Potential, one per attempt.
        {success !== undefined && (
          <>
            {" "}Each attempt has a {pct(success)} chance, and a miss {alwaysBreaks ? "destroys the item" : "can destroy it or drop it a level"}.
            {steps > 1 && <> All {steps} landing in a row: {pct(success ** steps)}.</>}
          </>
        )}
      </span>
    </div>
  );
}
