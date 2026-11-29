// A client-facing walkthrough needs two things the product itself does not have:
// a visible reminder that this is sample data, and a way back to a clean slate.
// Kept outside the vendored app tree so the product UI stays byte-identical.
import { resetDemoState } from "./mock/store.ts";

const BADGE_STYLE = [
  "position:fixed",
  "right:14px",
  "bottom:14px",
  "z-index:2147483647",
  "display:flex",
  "align-items:center",
  "gap:10px",
  "padding:7px 10px 7px 12px",
  "border-radius:999px",
  "border:1px solid rgba(255,255,255,0.16)",
  "background:rgba(14,16,22,0.82)",
  "color:rgba(255,255,255,0.72)",
  "font:500 11px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif",
  "letter-spacing:0.06em",
  "text-transform:uppercase",
  "box-shadow:0 6px 20px rgba(0,0,0,0.35)",
  "backdrop-filter:blur(6px)",
  "opacity:0.55",
  "transition:opacity 160ms ease",
].join(";");

const BUTTON_STYLE = [
  "all:unset",
  "cursor:pointer",
  "padding:4px 9px",
  "border-radius:999px",
  "border:1px solid rgba(255,255,255,0.22)",
  "color:rgba(255,255,255,0.9)",
  "font:inherit",
  "letter-spacing:0.04em",
].join(";");

export function mountDemoBadge(): void {
  if (document.querySelector("[data-velay-demo-badge]")) return;

  const badge = document.createElement("div");
  badge.setAttribute("data-velay-demo-badge", "true");
  badge.setAttribute("role", "note");
  badge.setAttribute("style", BADGE_STYLE);

  const label = document.createElement("span");
  label.textContent = "Demo · datos de ejemplo";

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reiniciar";
  reset.setAttribute("style", BUTTON_STYLE);
  reset.addEventListener("click", () => {
    // The store lives in memory: reseeding and reloading gives a clean walkthrough.
    resetDemoState();
    window.location.reload();
  });

  badge.addEventListener("mouseenter", () => { badge.style.opacity = "1"; });
  badge.addEventListener("mouseleave", () => { badge.style.opacity = "0.55"; });
  badge.append(label, reset);
  document.body.append(badge);
}
