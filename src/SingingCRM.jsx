import { useState, useEffect } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";

// type options + tag options
const EVENT_TYPES = ["Wedding", "Chuppah only", "Bar Mitzvah", "Lead", "Other"];
const TAG_DEFS = {
  "Volunteer": { bg: "#E1F5EE", color: "#085041" },
  "Chesed discount": { bg: "#EEEDFE", color: "#3C3489" },
  "Family": { bg: "#FAEEDA", color: "#633806" },
};
const REF_SOURCES = ["Personal referral", "WhatsApp group", "Saw me perform", "Repeat client", "Other"];

const INITIAL_EVENTS = [];

const NAVY = "#1e2b4a";
const GOLD = "#B8860B";
const INITIAL_VENUES = [];
const CONTACTS = [];
const MONTH_LABELS = { "01": "Jan", "02": "Feb", "03": "Mar", "04": "Apr", "05": "May", "06": "Jun", "07": "Jul", "08": "Aug", "09": "Sep", "10": "Oct", "11": "Nov", "12": "Dec" };

// ── Global "savings goal" settings (percentage + label), read by alert/reminder helpers ──
// Defaults to the original Tzedaka-at-20% behavior; configurable in Settings → Savings goal.
let GOAL_SETTINGS = { pct: 20, label: "Tzedaka", icon: "❤️", isTzedaka: true };
function goalAmountOf(myShare) { return Math.round((myShare || 0) * (GOAL_SETTINGS.pct / 100)); }

const pill = (status) => {
  if (status === "paid") return { background: "#E1F5EE", color: "#085041" };
  if (status === "partial") return { background: "#FAEEDA", color: "#633806" };
  if (status === "unpaid") return { background: "#FCEBEB", color: "#791F1F" };
  return { background: "#f0efe8", color: "#888" };
};

function typeLabel(ev) {
  if (ev.type === "Other") return ev.customType || "Other";
  return ev.type;
}

// Crew fees: keyboard + sound (unless same person) + any additional crew members
function crewFeesTotal(e) {
  const f = e.fin || {};
  const base = (f.kbf || 0) + (f.same ? 0 : (f.sndf || 0));
  const extra = (e.crew || []).reduce((s, c) => s + (Number(c.fee) || 0), 0);
  return base + extra;
}
// My share = total event fee minus all crew fees
function myShareOf(e) {
  const f = e.fin || {};
  return Math.max(0, (f.tot || 0) - crewFeesTotal(e));
}
// Total crew money still owed across keyboard, sound, and additional crew
function crewOwed(e) {
  const f = e.fin || {};
  let owed = Math.max(0, (f.kbf || 0) - (f.kbp || 0)) + (f.same ? 0 : Math.max(0, (f.sndf || 0) - (f.sndp || 0)));
  (e.crew || []).forEach(c => { owed += Math.max(0, (Number(c.fee) || 0) - (Number(c.paid) || 0)); });
  return owed;
}

function getAlerts(ev) {
  const f = ev.fin; const alerts = [];
  const my = myShareOf(ev);
  if (my > 0 && my - f.rcv > 0) alerts.push(`Client owes you ₪${(my - f.rcv).toLocaleString()} — ${ev.title}`);
  if (f.kbf - f.kbp > 0) alerts.push(`You owe keyboard ₪${(f.kbf - f.kbp).toLocaleString()} — ${ev.title}`);
  if (!f.same && f.sndf - f.sndp > 0) alerts.push(`You owe sound ₪${(f.sndf - f.sndp).toLocaleString()} — ${ev.title}`);
  (ev.crew || []).forEach(c => { const o = (Number(c.fee) || 0) - (Number(c.paid) || 0); if (o > 0) alerts.push(`You owe ${c.role || c.name || "crew"} ₪${o.toLocaleString()} — ${ev.title}`); });
  const tzt = goalAmountOf(my);
  if (tzt - f.tz > 0) alerts.push(`${GOAL_SETTINGS.label} ₪${(tzt - f.tz).toLocaleString()} still ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"} — ${ev.title}`);
  return alerts;
}

// alerts split into the three dashboard categories, each item keeping its event
function categorizeAlerts(events) {
  const client = [], crew = [], tz = [];
  events.forEach(ev => {
    const f = ev.fin;
    const my = myShareOf(ev);
    if (my > 0 && my - f.rcv > 0) client.push({ ev, text: `Client owes you ₪${(my - f.rcv).toLocaleString()}` });
    if (f.kbf - f.kbp > 0) crew.push({ ev, text: `Owe keyboard ₪${(f.kbf - f.kbp).toLocaleString()}` });
    if (!f.same && f.sndf - f.sndp > 0) crew.push({ ev, text: `Owe sound ₪${(f.sndf - f.sndp).toLocaleString()}` });
    (ev.crew || []).forEach(c => { const o = (Number(c.fee) || 0) - (Number(c.paid) || 0); if (o > 0) crew.push({ ev, text: `Owe ${c.role || c.name || "crew"} ₪${o.toLocaleString()}` }); });
    const tzt = goalAmountOf(my);
    if (tzt - f.tz > 0) tz.push({ ev, text: `${GOAL_SETTINGS.label} ₪${(tzt - f.tz).toLocaleString()} still ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"}` });
  });
  return { client, crew, tz };
}

// monthly collected income (descending months)
function monthlyIncome(events) {
  const map = {};
  events.forEach(ev => { if (ev.fin.rcv > 0) map[ev.ym] = (map[ev.ym] || 0) + ev.fin.rcv; });
  return Object.keys(map).sort().map(ym => {
    const [y, m] = ym.split("-");
    return { ym, label: `${MONTH_LABELS[m]} ${y.slice(2)}`, income: map[ym] };
  });
}

function Tag({ name }) {
  const def = TAG_DEFS[name] || { bg: "#f0efe8", color: "#888" };
  return <span style={{ fontSize: 9, padding: "1px 7px", borderRadius: 20, fontWeight: 500, background: def.bg, color: def.color }}>{name}</span>;
}

// Star rating display (gold filled / outline)
function Stars({ value, size = 13 }) {
  const full = Math.round(value || 0);
  return <span style={{ color: "#E0A82E", fontSize: size, letterSpacing: 1, whiteSpace: "nowrap" }}>{"★".repeat(Math.max(0, full))}{"☆".repeat(Math.max(0, 5 - full))}</span>;
}

// rating for an event: explicit ev.rating, else parsed "N star" from feedback, else 5 if any feedback
function ratingOf(ev) {
  if (typeof ev.rating === "number") return ev.rating;
  const m = (ev.feedback || "").match(/(\d)\s*star/i);
  if (m) return Number(m[1]);
  return ev.feedback ? 5 : null;
}

// Self-contained line icons (no external font needed)
function Icon({ name, size = 18 }) {
  const a = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  const shapes = {
    dashboard: <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>,
    events: <><rect x="3" y="4.5" width="18" height="16.5" rx="2" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /></>,
    contacts: <><circle cx="9" cy="7.5" r="3" /><path d="M3.5 20v-1a5 5 0 0 1 5-5h1a5 5 0 0 1 5 5v1" /><path d="M16 4.2a3 3 0 0 1 0 6.6M20.5 20v-1a5 5 0 0 0-3.5-4.8" /></>,
    venues: <><path d="M12 21.5s-6.5-5.4-6.5-11A6.5 6.5 0 0 1 18.5 10.5c0 5.6-6.5 11-6.5 11z" /><circle cx="12" cy="10.2" r="2.4" /></>,
    reminders: <><path d="M6 9.5a6 6 0 0 1 12 0c0 4.5 1.8 5.7 2.3 6.1a.5.5 0 0 1-.3.9H3.9a.5.5 0 0 1-.3-.9C4.2 15.2 6 14 6 9.5z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
    revenue: <><ellipse cx="12" cy="6" rx="7.5" ry="3" /><path d="M4.5 6v6c0 1.6 3.4 3 7.5 3s7.5-1.4 7.5-3V6" /><path d="M4.5 12v6c0 1.6 3.4 3 7.5 3s7.5-1.4 7.5-3v-6" /></>,
    feedback: <><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z" /></>,
    referrals: <><circle cx="6" cy="12" r="2.4" /><circle cx="18" cy="5.8" r="2.4" /><circle cx="18" cy="18.2" r="2.4" /><path d="M8.2 10.9 15.7 7M8.2 13.1l7.5 3.9" /></>,
    ai: <><path d="M11 3.5l1.7 4.4 4.4 1.7-4.4 1.7L11 15.7 9.3 11.3 4.9 9.6l4.4-1.7z" /><path d="M18 14l.8 2 2 .8-2 .8L18 19.6 17.2 17.6l-2-.8 2-.8z" /></>,
    account: <><circle cx="9" cy="7" r="2.3" /><circle cx="15" cy="17" r="2.3" /><path d="M4 7h2.6M11.4 7H20M4 17h8.6M17.4 17H20" /></>,
  };
  return <svg {...a}>{shapes[name] || <rect x="4" y="4" width="16" height="16" rx="3" />}</svg>;
}

// ── Mobile support ────────────────────────────────────────────────────────────
// True below 640px wide OR on any touch-primary device. Components use this to
// switch to bottom-tab navigation, larger touch targets, and always-visible icons.
function useIsMobile() {
  const [mobile, setMobile] = useState(() => {
    try { return window.matchMedia("(max-width: 640px)").matches || window.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; }
  });
  useEffect(() => {
    try {
      const mqW = window.matchMedia("(max-width: 640px)");
      const mqT = window.matchMedia("(pointer: coarse)");
      const upd = () => setMobile(mqW.matches || mqT.matches);
      mqW.addEventListener("change", upd); mqT.addEventListener("change", upd);
      return () => { mqW.removeEventListener("change", upd); mqT.removeEventListener("change", upd); };
    } catch (e) {}
  }, []);
  return mobile;
}

// Bottom tab bar for mobile: 4 main tabs + "More" sheet with the rest
function MobileNav({ view, setView }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const mainTabs = [
    { id: "dashboard", emoji: "🏠", label: "Home" },
    { id: "events", emoji: "📅", label: "Bookings" },
    { id: "contacts", emoji: "👥", label: "Contacts" },
    { id: "reminders", emoji: "🔔", label: "Reminders" },
  ];
  const moreItems = [
    { id: "venues", emoji: "📍", label: "Venues" },
    { id: "revenue", emoji: "💰", label: "Revenue" },
    { id: "feedback", emoji: "⭐", label: "Feedback" },
    { id: "referrals", emoji: "🔗", label: "Referrals" },
    { id: "ai", emoji: "✨", label: "AI Assistant" },
    { id: "account", emoji: "⚙️", label: "Settings" },
  ];
  const inMore = moreItems.some(i => i.id === view);
  return (
    <>
      {moreOpen && (
        <div onClick={e => { if (e.target === e.currentTarget) setMoreOpen(false); }}
          style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 240, display: "flex", alignItems: "flex-end" }}>
          <div style={{ width: "100%", background: "#fff", borderRadius: "16px 16px 0 0", padding: "14px 14px calc(14px + env(safe-area-inset-bottom, 0px))", boxShadow: "0 -8px 30px rgba(0,0,0,0.2)" }}>
            <div style={{ width: 36, height: 4, borderRadius: 2, background: "#ddd", margin: "0 auto 14px" }} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              {moreItems.map(item => (
                <button key={item.id} onClick={() => { setView(item.id); setMoreOpen(false); }}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "14px 6px", borderRadius: 12, cursor: "pointer", border: "none", background: view === item.id ? "#EEEDFE" : "var(--color-background-secondary)", color: "var(--color-text-primary)" }}>
                  <span style={{ fontSize: 22 }}>{item.emoji}</span>
                  <span style={{ fontSize: 11, fontWeight: view === item.id ? 600 : 400 }}>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div style={{ display: "flex", background: NAVY, borderTop: "0.5px solid rgba(255,255,255,0.15)", paddingBottom: "env(safe-area-inset-bottom, 0px)", flexShrink: 0 }}>
        {mainTabs.map(t => (
          <button key={t.id} onClick={() => { setView(t.id); setMoreOpen(false); }}
            style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "8px 0 7px", border: "none", cursor: "pointer", background: "transparent", color: view === t.id ? "#F5E6B0" : "rgba(255,255,255,0.75)" }}>
            <span style={{ fontSize: 19, lineHeight: 1, filter: view === t.id ? "none" : "grayscale(0.5)" }}>{t.emoji}</span>
            <span style={{ fontSize: 10, fontWeight: view === t.id ? 700 : 400 }}>{t.label}</span>
          </button>
        ))}
        <button onClick={() => setMoreOpen(v => !v)}
          style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "8px 0 7px", border: "none", cursor: "pointer", background: "transparent", color: (inMore || moreOpen) ? "#F5E6B0" : "rgba(255,255,255,0.75)" }}>
          <span style={{ fontSize: 19, lineHeight: 1 }}>☰</span>
          <span style={{ fontSize: 10, fontWeight: (inMore || moreOpen) ? 700 : 400 }}>More</span>
        </button>
      </div>
    </>
  );
}

// ── Sidebar ──────────────────────────────────────────────────────────────────
function Sidebar({ view, setView, brand }) {
  const groups = [
    { section: "Main", items: [
      { id: "dashboard", icon: "ti-layout-dashboard", label: "Dashboard" },
      { id: "events", icon: "ti-calendar-event", label: "Bookings" },
      { id: "contacts", icon: "ti-users", label: "Contacts" },
      { id: "venues", icon: "ti-building", label: "Venues" },
    ]},
    { section: "Operations", items: [
      { id: "reminders", icon: "ti-bell", label: "Reminders" },
      { id: "revenue", icon: "ti-coin", label: "Revenue" },
    ]},
    { section: "Insights", items: [
      { id: "feedback", icon: "ti-message-2-star", label: "Feedback" },
      { id: "referrals", icon: "ti-share", label: "Referrals" },
    ]},
    { section: "Tools", items: [
      { id: "ai", icon: "ti-sparkles", label: "AI Assistant" },
      { id: "account", icon: "ti-settings", label: "Settings" },
    ]},
  ];
  return (
    <div style={{ width: 210, minWidth: 210, background: NAVY, display: "flex", flexDirection: "column", borderRadius: "12px 0 0 12px", overflow: "hidden" }}>
      <div style={{ padding: "18px 16px 14px", borderBottom: "0.5px solid rgba(255,255,255,0.12)" }}>
        <div onClick={() => setView("account")} title="My info & settings"
          style={{ fontSize: 15, fontWeight: 500, color: "#fff", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>🎵 {brand || "Your business name"}</span>
        </div>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", marginTop: 2 }}>Singing CRM</div>
        <div style={{ height: 2, background: "linear-gradient(90deg,#B8860B,#F5E6B0,#B8860B)", marginTop: 10, borderRadius: 1 }} />
      </div>
      <div style={{ flex: 1, padding: "10px 8px", display: "flex", flexDirection: "column", gap: 2, overflowY: "auto" }}>
        {groups.map(g => (
          <div key={g.section}>
            <div style={{ fontSize: 10, fontWeight: 500, color: "rgba(255,255,255,0.4)", letterSpacing: "0.08em", textTransform: "uppercase", padding: "10px 8px 4px" }}>{g.section}</div>
            {g.items.map(item => (
              <button key={item.id} onClick={() => setView(item.id)}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 8, cursor: "pointer", fontSize: 13, border: "none", width: "100%", textAlign: "left", background: view === item.id ? "rgba(184,134,11,0.3)" : "transparent", color: view === item.id ? "#F5E6B0" : "#fff" }}>
                <span style={{ width: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon name={item.id} /></span>
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Event row ─────────────────────────────────────────────────────────────────
// Small modal to confirm cancellation from the booking list
function CancelConfirmModal({ ev, onConfirm, onClose }) {
  const [cancelledBy, setCancelledBy] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: 20 }}>
      <div style={{ background: "#fff", borderRadius: 14, width: 380, boxShadow: "0 12px 40px rgba(0,0,0,0.25)", padding: 22 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: "#791F1F", marginBottom: 4 }}>🚫 Cancel booking?</div>
        <div style={{ fontSize: 12, color: "#791F1F", opacity: 0.8, marginBottom: 16, lineHeight: 1.6 }}>
          <strong>{ev.title}</strong> will be kept with all its data — it moves to a Cancelled section and is excluded from your stats.
        </div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "#888", marginBottom: 6 }}>Who cancelled?</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[["me", "I cancelled"], ["client", "Client cancelled"]].map(([val, label]) => (
              <button key={val} onClick={() => setCancelledBy(val)}
                style={{ flex: 1, padding: "8px 0", borderRadius: 8, fontSize: 12, cursor: "pointer", fontWeight: cancelledBy === val ? 600 : 400, border: cancelledBy === val ? "1.5px solid #791F1F" : "0.5px solid #f0c9c9", background: cancelledBy === val ? "#791F1F" : "#FCEBEB", color: cancelledBy === val ? "#fff" : "#791F1F", transition: "all 0.1s" }}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "#888", marginBottom: 6 }}>Reason <span style={{ opacity: 0.6 }}>(optional)</span></div>
          <textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="e.g. Family emergency, double booking, venue issue…" rows={2}
            style={{ width: "100%", fontSize: 12, borderRadius: 8, border: "0.5px solid #f0c9c9", background: "#FCEBEB", padding: "8px 10px", resize: "none", outline: "none", boxSizing: "border-box", color: "#791F1F", fontFamily: "inherit" }} />
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "8px 16px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid #ddd", background: "none", color: "#555" }}>Never mind</button>
          <button onClick={() => {
            if (!cancelledBy) { alert("Please choose who cancelled — you or the client."); return; }
            onConfirm({ ...ev, cancelled: true, cancelledBy, cancelReason });
          }} style={{ padding: "8px 16px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "none", background: "#791F1F", color: "#fff", fontWeight: 500 }}>Confirm cancellation</button>
        </div>
      </div>
    </div>
  );
}

function EventRow({ ev, onClick, onCancel, onUncancel, daysInfo }) {
  const [hovered, setHovered] = useState(false);
  const isMobile = useIsMobile();
  const showIcons = isMobile || hovered; // no hover on touch — always show
  const t = typeLabel(ev);
  const dn = daysUntil(ev);
  const past = dn !== null && dn < 0;
  const cancelled = ev.cancelled;
  const dot = cancelled ? "#ccc" : ev.type === "Wedding" ? "#7F77DD" : ev.type === "Chuppah only" ? "#D4537E" : ev.type === "Bar Mitzvah" ? "#1D9E75" : ev.type === "Lead" ? "#EF9F27" : "#888";
  const badgeBg = cancelled ? "#f5f5f4" : ev.type === "Wedding" ? "#EEEDFE" : ev.type === "Chuppah only" ? "#FBEAF0" : ev.type === "Bar Mitzvah" ? "#E1F5EE" : ev.type === "Lead" ? "#FAEEDA" : "#f0efe8";
  const badgeColor = cancelled ? "#999" : ev.type === "Wedding" ? "#3C3489" : ev.type === "Chuppah only" ? "#72243E" : ev.type === "Bar Mitzvah" ? "#085041" : ev.type === "Lead" ? "#633806" : "#5F5E5A";
  const strike = (past || cancelled) ? { textDecoration: "line-through", textDecorationThickness: "1px", textDecorationColor: "rgba(0,0,0,0.3)" } : {};
  const iconBtn = { width: isMobile ? 34 : 28, height: isMobile ? 34 : 28, borderRadius: 7, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 15 : 13, flexShrink: 0, transition: "opacity 0.12s", opacity: showIcons ? 1 : 0, pointerEvents: showIcons ? "auto" : "none" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 16px", cursor: "pointer", borderBottom: "0.5px solid var(--color-border-tertiary)", opacity: cancelled ? 0.6 : past ? 0.72 : 1, background: hovered ? "var(--color-background-secondary)" : "transparent" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}>
      <div style={{ width: 8, height: 8, borderRadius: "50%", background: dot, flexShrink: 0 }} />
      <div onClick={onClick} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 13, color: "var(--color-text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...strike }}>{ev.title}</span>
          {cancelled && <span style={{ fontSize: 10, padding: "1px 7px", borderRadius: 20, background: "#FCEBEB", color: "#791F1F", fontWeight: 500, flexShrink: 0 }}>Cancelled{ev.cancelledBy === "me" ? " — by me" : ev.cancelledBy === "client" ? " — by client" : ""}</span>}
          {!cancelled && (ev.tags || []).map(tag => <Tag key={tag} name={tag} />)}
        </div>
        <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 1, ...strike }}>{fmtDate(ev.date)} · {ev.hall}</div>
        {cancelled && ev.cancelReason && <div style={{ fontSize: 11, color: "#791F1F", marginTop: 2, opacity: 0.8, fontStyle: "italic" }}>Reason: {ev.cancelReason}</div>}
      </div>
      {/* Action icons — hover-revealed on desktop, always visible on touch.
          Only rendered when a handler is wired, so rows without cancel support
          (e.g. the dashboard preview list) never show a dead button. */}
      <div style={{ display: "flex", gap: 4, alignItems: "center", flexShrink: 0 }}>
        {!isMobile && <button title="Edit booking" onClick={e => { e.stopPropagation(); onClick(); }}
          style={{ ...iconBtn, background: "var(--color-background-secondary)", color: "var(--color-text-secondary)" }}>✏️</button>}
        {!cancelled && onCancel && <button title="Cancel booking" onClick={e => { e.stopPropagation(); onCancel(ev); }}
          style={{ ...iconBtn, background: "#FCEBEB", color: "#791F1F" }}>🚫</button>}
        {cancelled && onUncancel && <button title="Uncancel booking" onClick={e => { e.stopPropagation(); onUncancel(ev); }}
          style={{ ...iconBtn, background: "#E1F5EE", color: "#085041" }}>↩</button>}
      </div>
      {!cancelled && daysInfo}
      {!isMobile && <div style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, background: badgeBg, color: badgeColor, flexShrink: 0 }}>{t}</div>}
    </div>
  );
}

// ── Global display settings (time zone + date format), read by date helpers ────
let APP_SETTINGS = { tz: null, dateFmt: "dmy" };
const TIMEZONES = (() => {
  try { if (typeof Intl.supportedValuesOf === "function") return Intl.supportedValuesOf("timeZone"); } catch (e) {}
  return ["Asia/Jerusalem", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Moscow", "Asia/Dubai", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney", "UTC"];
})();
function parseDate(input) {
  if (!input) return null;
  if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
  const d = new Date(input);
  return isNaN(d.getTime()) ? null : d;
}
// today's calendar date in the chosen time zone (as a local-midnight Date)
function tzToday() {
  const now = new Date();
  if (APP_SETTINGS.tz) {
    try {
      const s = now.toLocaleString("en-US", { timeZone: APP_SETTINGS.tz, year: "numeric", month: "2-digit", day: "2-digit" });
      const m = s.match(/(\d{1,2})\D+(\d{1,2})\D+(\d{4})/);
      if (m) return new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
    } catch (e) {}
  }
  const t = new Date(); t.setHours(0, 0, 0, 0); return t;
}
// format any date for display per the chosen format (US mm/dd/yyyy vs EU dd/mm/yyyy)
function fmtDate(input) {
  const d = parseDate(input);
  if (!d) return typeof input === "string" ? input : "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = d.getFullYear();
  return APP_SETTINGS.dateFmt === "mdy" ? `${mm}/${dd}/${yy}` : `${dd}/${mm}/${yy}`;
}

// Days remaining until an event (negative = already passed)
function daysUntil(ev) {
  const d = parseDate(ev.date);
  if (!d) return null;
  d.setHours(0, 0, 0, 0);
  const today = tzToday();
  return Math.round((d - today) / 86400000);
}

function DaysPill({ ev, emphasis }) {
  const n = daysUntil(ev);
  if (n === null) return <span style={{ fontSize: emphasis ? 13 : 10, color: "var(--color-text-tertiary)", whiteSpace: "nowrap", flexShrink: 0 }}>Date TBD</span>;
  const label = n > 0 ? `${n} day${n === 1 ? "" : "s"} left` : n === 0 ? "Today" : `${Math.abs(n)} day${Math.abs(n) === 1 ? "" : "s"} ago`;
  if (emphasis) return <span style={{ fontSize: 15, fontWeight: 700, color: "#D1242F", whiteSpace: "nowrap", flexShrink: 0 }}>{label}</span>;
  const color = n < 0 ? "#86847d" : n === 0 ? "#A32D2D" : n <= 7 ? "#BA7517" : "#1D9E75";
  return <span style={{ fontSize: 10, fontWeight: 500, color, whiteSpace: "nowrap", flexShrink: 0 }}>{label}</span>;
}

// Sort options shared by the dashboard and bookings list
const SORT_OPTS = [
  ["date-asc", "Oldest → newest"],
  ["date-desc", "Newest → oldest"],
  ["type", "Event type"],
  ["venue", "Venue"],
];
function sortEvents(events, sort) {
  const time = ev => { const d = new Date(ev.date); return isNaN(d.getTime()) ? null : d.getTime(); };
  const byDate = (a, b, dir = 1) => {
    const ta = time(a), tb = time(b);
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;            // undated (TBD) always last
    if (tb == null) return -1;
    return dir * (ta - tb);
  };
  const arr = [...events];
  if (sort === "date-desc") arr.sort((a, b) => byDate(a, b, -1));
  else if (sort === "type") arr.sort((a, b) => typeLabel(a).localeCompare(typeLabel(b)) || byDate(a, b));
  else if (sort === "venue") arr.sort((a, b) => (a.hall || "~").localeCompare(b.hall || "~") || byDate(a, b));
  else arr.sort((a, b) => byDate(a, b)); // date-asc (default)
  return arr;
}
function SortSelect({ value, onChange }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>Sort:</span>
      <select value={value} onChange={e => onChange(e.target.value)}
        style={{ fontSize: 11, padding: "4px 8px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-secondary)", cursor: "pointer" }}>
        {SORT_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

function FinBadge({ status, text }) {
  return <span style={{ fontSize: 11, padding: "3px 10px", borderRadius: 20, fontWeight: 500, ...pill(status) }}>{text}</span>;
}

// due-date label + color from any parseable date string (ISO or "Nov 14, 2024")
function dueMeta(dateStr) {
  const d = parseDate(dateStr);
  if (!d) return { label: "No due date", color: "#86847d", n: 99999 };
  const today = tzToday(); d.setHours(0, 0, 0, 0);
  const n = Math.round((d - today) / 86400000);
  const label = n > 7 ? `Due ${fmtDate(d)}` : n > 1 ? `Due in ${n} days` : n === 1 ? "Due tomorrow"
    : n === 0 ? "Due today" : n === -1 ? "1 day overdue" : `${Math.abs(n)} days overdue`;
  const color = n < 0 ? "#A32D2D" : n <= 7 ? "#BA7517" : "#1D9E75";
  return { label, color, n };
}

// derive live reminders from bookings — money to collect/pay, tzedaka, upcoming prep
function buildAutoReminders(events) {
  const out = [];
  events.forEach(ev => {
    const f = ev.fin; const my = myShareOf(ev);
    const sub = `${ev.type === "Other" ? (ev.customType || "Event") : ev.type} · ${fmtDate(ev.date)}`;
    const n = daysUntil(ev);
    if (my > 0 && my - f.rcv > 0) out.push({ id: `${ev.id}:client`, icon: "💰", text: `Collect ₪${(my - f.rcv).toLocaleString()} balance — ${ev.title}`, sub, ev });
    if (f.kbf - f.kbp > 0) out.push({ id: `${ev.id}:kb`, icon: "🎹", text: `Pay keyboard ₪${(f.kbf - f.kbp).toLocaleString()}${ev.kb && ev.kb !== "None" ? ` (${ev.kb})` : ""} — ${ev.title}`, sub, ev });
    if (!f.same && f.sndf - f.sndp > 0) out.push({ id: `${ev.id}:snd`, icon: "🔊", text: `Pay sound ₪${(f.sndf - f.sndp).toLocaleString()}${ev.snd && !["None", "Self"].includes(ev.snd) ? ` (${ev.snd})` : ""} — ${ev.title}`, sub, ev });
    (ev.crew || []).forEach(c => { const o = (Number(c.fee) || 0) - (Number(c.paid) || 0); if (o > 0) out.push({ id: `${ev.id}:crew:${c.id}`, icon: "🎤", text: `Pay ${c.role || c.name || "crew"} ₪${o.toLocaleString()}${c.name ? ` (${c.name})` : ""} — ${ev.title}`, sub, ev }); });
    const tzt = goalAmountOf(my);
    if (tzt - f.tz > 0) out.push({ id: `${ev.id}:tz`, icon: GOAL_SETTINGS.icon, text: `${GOAL_SETTINGS.isTzedaka ? "Give" : "Set aside"} ${GOAL_SETTINGS.label.toLowerCase()} ₪${(tzt - f.tz).toLocaleString()} — ${ev.title}`, sub, ev });
    if (n !== null && n >= 0 && n <= 14) out.push({ id: `${ev.id}:prep`, icon: "📋", text: `Confirm details & song list — ${ev.title}`, sub, ev });
  });
  return out;
}


function Alert({ type, children }) {
  const styles = {
    warning: { background: "#FAEEDA", color: "#633806", border: "0.5px solid #FAC775" },
    success: { background: "#E1F5EE", color: "#085041", border: "0.5px solid #9FE1CB" },
    info: { background: "#EEEDFE", color: "#3C3489", border: "0.5px solid #CECBF6" },
  };
  return <div style={{ fontSize: 11, padding: "8px 12px", borderRadius: 8, display: "flex", alignItems: "center", gap: 6, lineHeight: 1.5, ...styles[type] }}>{children}</div>;
}

function NIS({ value, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, background: "var(--color-background-secondary)", overflow: "hidden", width: 130 }}>
      <span style={{ padding: "0 8px", fontSize: 12, color: "var(--color-text-tertiary)", borderRight: "0.5px solid var(--color-border-tertiary)", height: 32, display: "flex", alignItems: "center" }}>₪</span>
      <input type="number" value={value || ""} onChange={e => onChange(Number(e.target.value) || 0)}
        style={{ border: "none", background: "transparent", padding: "6px 8px", fontSize: 13, color: "var(--color-text-primary)", outline: "none", width: 80 }} placeholder="0" />
    </div>
  );
}

const inputStyle = { fontSize: 13, color: "var(--color-text-primary)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, padding: "7px 10px", width: "100%", outline: "none" };

// Ensure a celebrants object always has the expected shape (always 3 phone slots)
function initCeleb(c) {
  const base = c || {};
  const phones = (base.phones || []).slice(0, 3).map(p => ({ who: p.who || "", num: p.num || "" }));
  while (phones.length < 3) phones.push({ who: "", num: "" });
  return { last: base.last || "", first: base.first || "", note: base.note || "", phones, email: base.email || "" };
}

// Default selectable contact categories (grows when the user adds an "Other")
const DEFAULT_CONTACT_CATS = ["Celebrants", "Keyboard player", "Sound technician", "Lead"];
const CONTACT_CAT_STYLE = {
  "Celebrants": { bg: "#FBEAF0", color: "#72243E" },
  "Keyboard player": { bg: "#EEEDFE", color: "#3C3489" },
  "Sound technician": { bg: "#E1F5EE", color: "#085041" },
  "Crew": { bg: "#FAEEDA", color: "#633806" },
  "Lead": { bg: "#FDEEDD", color: "#9A5B00" },
};
const catStyle = (cat) => CONTACT_CAT_STYLE[cat] || { bg: "#eceae3", color: "#5F5E5A" };

// Normalize a contact "info" object (3 phone slots, all fields present)
function initInfo(x) {
  const b = x || {};
  const phones = (b.phones || []).slice(0, 3).map(p => ({ who: p.who || "", num: p.num || "" }));
  while (phones.length < 3) phones.push({ who: "", num: "" });
  return { category: b.category || "Celebrants", last: b.last || "", first: b.first || "", name: b.name || "", note: b.note || "", phones, email: b.email || "" };
}

// Build a saved contact from an info object
function infoToContact(info) {
  const name = info.category === "Celebrants"
    ? (`${(info.last || "").trim()} ${(info.first || "").trim()}`.trim() || "New contact")
    : ((info.name || "").trim() || "New contact");
  const letters = name.replace(/[^A-Za-z\u0590-\u05FF ]/g, "").trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2);
  const initials = (letters || "?").toUpperCase();
  const st = catStyle(info.category);
  return { id: "ct" + Date.now(), initials, bg: st.bg, color: st.color, name, badge: info.category, badgeBg: st.bg, badgeColor: st.color, info: initInfo(info) };
}

// Unified contact card — used from booking sections and from the Contacts page
function ContactFormModal({ initial, chooseCategory, fromBooking, categories, onAddCategory, onClose, onSave }) {
  const [info, setInfo] = useState(() => initInfo(initial));
  const [otherMode, setOtherMode] = useState(false);
  const [otherText, setOtherText] = useState("");
  const [saveCat, setSaveCat] = useState(true);
  const upd = (k, v) => setInfo(p => ({ ...p, [k]: v }));
  const updPhone = (i, k, v) => setInfo(p => ({ ...p, phones: p.phones.map((ph, j) => j === i ? { ...ph, [k]: v } : ph) }));
  const effectiveCategory = otherMode ? (otherText.trim() || "Other") : info.category;
  const isCeleb = effectiveCategory === "Celebrants";
  const lbl = { fontSize: 11, color: "#86847d", marginBottom: 4 };
  const fld = { ...inputStyle, background: "#f5f4ef", color: "#1f1e1c", border: "0.5px solid rgba(0,0,0,0.20)" };
  const pillBtn = (active) => ({ fontSize: 11, padding: "5px 12px", borderRadius: 20, cursor: "pointer", fontWeight: 500, border: active ? "none" : "0.5px solid rgba(0,0,0,0.20)", background: active ? "#1f1e1c" : "transparent", color: active ? "#fff" : "#56544e" });
  const save = () => {
    if (otherMode && saveCat && otherText.trim()) onAddCategory(otherText.trim());
    onSave({ ...info, category: effectiveCategory });
  };
  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 200, borderRadius: 12, padding: 20, overflowY: "auto" }}>
      <div style={{ background: "#ffffff", borderRadius: 12, width: 470, border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)", overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: "0.5px solid rgba(0,0,0,0.10)" }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "#1f1e1c", display: "flex", alignItems: "center", gap: 6 }}>👤 {fromBooking ? "Save as a new contact" : "New contact"}</div>
          <div style={{ fontSize: 11, color: "#86847d", marginTop: 3 }}>{fromBooking ? "Want to save this contact with different details? Edits here won't change the booking." : "Fill in the details and pick a category."}</div>
        </div>
        <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          {chooseCategory && (
            <div>
              <div style={lbl}>Category</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {categories.map(cat => (
                  <button key={cat} onClick={() => { setOtherMode(false); upd("category", cat); }} style={pillBtn(!otherMode && info.category === cat)}>{cat}</button>
                ))}
                <button onClick={() => setOtherMode(true)} style={pillBtn(otherMode)}>Other…</button>
              </div>
              {otherMode && (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                  <input value={otherText} onChange={e => setOtherText(e.target.value)} placeholder="New category, e.g. Photographer" style={fld} />
                  <label style={{ fontSize: 11, color: "#56544e", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input type="checkbox" checked={saveCat} onChange={e => setSaveCat(e.target.checked)} style={{ margin: 0 }} />
                    Add “{otherText.trim() || "this"}” as a category I can choose from now on
                  </label>
                </div>
              )}
            </div>
          )}

          {isCeleb ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div><div style={lbl}>Last name</div><input value={info.last} onChange={e => upd("last", e.target.value)} style={fld} /></div>
              <div><div style={lbl}>First names</div><input value={info.first} onChange={e => upd("first", e.target.value)} style={fld} /></div>
            </div>
          ) : (
            <div><div style={lbl}>Name</div><input value={info.name} onChange={e => upd("name", e.target.value)} placeholder="Full name" style={fld} /></div>
          )}

          <div><div style={lbl}>Note</div><textarea value={info.note} onChange={e => upd("note", e.target.value)} rows={2} style={{ ...fld, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} /></div>
          <div>
            <div style={lbl}>Phone numbers</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {info.phones.map((p, i) => (
                <div key={i} style={{ display: "flex", gap: 8 }}>
                  <input value={p.who} onChange={e => updPhone(i, "who", e.target.value)} placeholder="Belongs to…" style={{ ...fld, flex: "0 0 38%" }} />
                  <input value={p.num} onChange={e => updPhone(i, "num", e.target.value)} type="tel" placeholder="Phone number" style={{ ...fld, flex: 1 }} />
                </div>
              ))}
            </div>
          </div>
          <div><div style={lbl}>Email address</div><input value={info.email} onChange={e => upd("email", e.target.value)} type="email" style={fld} /></div>
        </div>
        <div style={{ padding: "12px 18px", borderTop: "0.5px solid rgba(0,0,0,0.10)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid rgba(0,0,0,0.20)", background: "none", color: "#1f1e1c" }}>Cancel</button>
          <button onClick={save} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "none", background: GOLD, color: "#fff" }}>Save contact</button>
        </div>
      </div>
    </div>
  );
}

// Build "open in maps" links from a free-text address
function mapLinks(address) {
  const q = encodeURIComponent(address);
  return [
    { label: "Google Maps", icon: "🗺️", url: `https://www.google.com/maps/search/?api=1&query=${q}` },
    { label: "Waze", icon: "🚗", url: `https://waze.com/ul?q=${q}` },
    { label: "Apple Maps", icon: "🍎", url: `https://maps.apple.com/?q=${q}` },
    { label: "Moovit", icon: "🚌", url: `https://moovit.com/?to=${q}` },
  ];
}

// Address field with type-ahead suggestions (OpenStreetMap — free, no key needed)
function AddressInput({ value, onChange, fld }) {
  const [q, setQ] = useState(value || "");
  const [sugs, setSugs] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => { setQ(value || ""); }, [value]);
  useEffect(() => {
    if (!q || q.trim().length < 3) { setSugs([]); return; }
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (active) setSugs(Array.isArray(data) ? data.map(d => d.display_name) : []);
      } catch { if (active) setSugs([]); }
    }, 400);
    return () => { active = false; clearTimeout(t); };
  }, [q]);
  return (
    <div style={{ position: "relative" }}>
      <input value={q} onChange={e => { setQ(e.target.value); onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Start typing an address…" style={fld} />
      {open && sugs.length > 0 && (
        <div style={{ position: "absolute", zIndex: 10, top: "100%", left: 0, right: 0, marginTop: 4, background: "#fff", border: "0.5px solid rgba(0,0,0,0.20)", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.18)", maxHeight: 180, overflowY: "auto" }}>
          {sugs.map((s, i) => (
            <div key={i} onMouseDown={() => { onChange(s); setQ(s); setOpen(false); }}
              style={{ padding: "8px 12px", fontSize: 12, color: "#1f1e1c", cursor: "pointer", borderBottom: "0.5px solid rgba(0,0,0,0.06)", lineHeight: 1.4 }}>{s}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// Full venue card — official name, nickname (the displayed name), address + map links, note
function VenueModal({ venue, isNew, onClose, onSave }) {
  const [official, setOfficial] = useState(venue.official || "");
  const [nickname, setNickname] = useState(venue.name || "");
  const [address, setAddress] = useState(venue.address || "");
  const [note, setNote] = useState(venue.note || "");
  const lbl = { fontSize: 11, color: "#86847d", marginBottom: 4 };
  const fld = { ...inputStyle, background: "#f5f4ef", color: "#1f1e1c", border: "0.5px solid rgba(0,0,0,0.20)" };
  const mainName = (nickname.trim() || official.trim());
  const links = address.trim() ? mapLinks(address.trim()) : [];
  const save = () => {
    if (!mainName) return;
    onSave({ id: venue.id || ("v" + Date.now()), name: mainName, official: official.trim(), address: address.trim(), note: note.trim() }, venue.name);
  };
  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 200, borderRadius: 12, padding: 20, overflowY: "auto" }}>
      <div style={{ background: "#ffffff", borderRadius: 12, width: 460, border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)", overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: "0.5px solid rgba(0,0,0,0.10)", fontSize: 14, fontWeight: 500, color: "#1f1e1c", display: "flex", alignItems: "center", gap: 6 }}>📍 {isNew ? "Add a venue" : "Venue"}</div>
        <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div><div style={lbl}>Official name</div><input value={official} onChange={e => setOfficial(e.target.value)} placeholder="As it's officially called" style={fld} /></div>
          <div><div style={lbl}>Nickname <span style={{ color: "#86847d" }}>(shown as the main name)</span></div><input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="What you call it" style={fld} /></div>
          <div><div style={lbl}>Address</div><AddressInput value={address} onChange={setAddress} fld={fld} /></div>
          {links.length > 0 && (
            <div>
              <div style={lbl}>Open in</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {links.map(l => (
                  <a key={l.label} href={l.url} target="_blank" rel="noreferrer"
                    style={{ fontSize: 11, padding: "5px 10px", borderRadius: 20, border: "0.5px solid rgba(0,0,0,0.20)", color: "#1f1e1c", textDecoration: "none", display: "flex", alignItems: "center", gap: 4 }}>
                    {l.icon} {l.label}
                  </a>
                ))}
              </div>
              <div style={{ fontSize: 10, color: "#86847d", marginTop: 4 }}>Opens in your browser (Chrome/Safari) or the app.</div>
            </div>
          )}
          <div><div style={lbl}>Note</div><textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Parking, sound setup, contact person…" style={{ ...fld, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} /></div>
        </div>
        <div style={{ padding: "12px 18px", borderTop: "0.5px solid rgba(0,0,0,0.10)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid rgba(0,0,0,0.20)", background: "none", color: "#1f1e1c" }}>Cancel</button>
          <button onClick={save} disabled={!mainName} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: mainName ? "pointer" : "not-allowed", border: "none", background: mainName ? GOLD : "#d8d6cf", color: "#fff" }}>{isNew ? "Add venue" : "Save venue"}</button>
        </div>
      </div>
    </div>
  );
}

// ── Event Modal ───────────────────────────────────────────────────────────────
function EventModal({ ev, isNew, onClose, onSave, onAutoSave, onAskAI, venues, onAddVenue, onAddContact, categories, onAddCategory, contacts, onOpenContact }) {
  const [tab, setTab] = useState("celeb");
  const [fin, setFin] = useState({ ...ev.fin });
  const [hall, setHall] = useState(ev.hall);
  const [ref, setRef] = useState(ev.ref);
  const [refSource, setRefSource] = useState(ev.refSource);
  const [showVenue, setShowVenue] = useState(false);
  const [kb, setKb] = useState(ev.kb);
  const [snd, setSnd] = useState(ev.snd);
  const [songs, setSongs] = useState(ev.songs);
  const [notes, setNotes] = useState(ev.notes);
  const [type, setType] = useState(ev.type);
  const [customType, setCustomType] = useState(ev.customType || "");
  const [tags, setTags] = useState([...ev.tags]);
  // dateISO drives the date. Older bookings may only have display text ("June 22, 2026"),
  // so fall back to parsing that — this makes dates editable on every booking, not just new ones.
  const [dateISO, setDateISO] = useState(() => {
    if (ev.dateISO) return ev.dateISO;
    if (ev.date && ev.date !== "Date TBD") {
      const d = new Date(ev.date);
      if (!isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    return "";
  });
  const [celeb, setCeleb] = useState(() => initCeleb(ev.celeb));
  const updCeleb = (k, v) => setCeleb(c => ({ ...c, [k]: v }));
  const updPhone = (i, k, v) => setCeleb(c => ({ ...c, phones: c.phones.map((p, j) => j === i ? { ...p, [k]: v } : p) }));
  const [crew, setCrew] = useState(() => (ev.crew || []).map(c => ({ id: c.id || ("cr" + Math.random().toString(36).slice(2)), role: c.role || "", name: c.name || "", fee: c.fee || 0, paid: c.paid || 0 })));
  const [crewModal, setCrewModal] = useState(null); // null | { id?, role, name }
  const updCrew = (id, k, v) => setCrew(cs => cs.map(c => c.id === id ? { ...c, [k]: v } : c));
  const rmCrew = (id) => setCrew(cs => cs.filter(c => c.id !== id));
  const saveCrew = (data) => {
    if (data.id) setCrew(cs => cs.map(c => c.id === data.id ? { ...c, role: data.role, name: data.name } : c));
    else setCrew(cs => [...cs, { id: "cr" + Date.now(), role: data.role, name: data.name, fee: 0, paid: 0 }]);
    setCrewModal(null);
  };
  const [addContactInit, setAddContactInit] = useState(null);
  const [contactSaved, setContactSaved] = useState(false);

  // find a saved contact by name and render the name as a link that opens their card
  const contactByName = (name) => (contacts || []).find(c => c.name && name && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const nameLink = (name) => {
    const n = (name || "").trim();
    if (!n) return null;
    const c = contactByName(n);
    if (c && onOpenContact) return <span onClick={(e) => { e.stopPropagation(); onOpenContact(c); }} title="Open contact card" style={{ color: NAVY, cursor: "pointer", textDecoration: "underline", textDecorationColor: "rgba(30,43,74,0.4)", fontWeight: 500 }}>{n}</span>;
    return <span style={{ color: "var(--color-text-secondary)" }}>{n}</span>;
  };

  const upd = (k, v) => setFin(f => ({ ...f, [k]: v }));
  const toggleTag = (t) => setTags(ts => ts.includes(t) ? ts.filter(x => x !== t) : [...ts, t]);
  const onHallChange = (val) => { if (val === "__other__") { setShowVenue(true); } else { setHall(val); } };
  const hallNames = venues.map(v => v.name);
  const hallOptions = hallNames.includes(hall) || !hall ? hallNames : [hall, ...hallNames];
  const myShare = myShareOf({ fin, crew });
  const tzt = goalAmountOf(myShare);
  const tzPct = tzt > 0 ? Math.min(100, Math.round((fin.tz / tzt) * 100)) : 0;

  const clientStatus = !myShare ? "na" : fin.rcv >= myShare ? "paid" : fin.rcv > 0 ? "partial" : "unpaid";
  const clientOwed = myShare - (fin.rcv || 0);
  const kbOwed = (fin.kbf || 0) - (fin.kbp || 0);
  const kbStatus = !fin.kbf ? "na" : kbOwed <= 0 ? "paid" : fin.kbp > 0 ? "partial" : "unpaid";
  const sndOwed = (fin.sndf || 0) - (fin.sndp || 0);
  const sndStatus = !fin.sndf ? "na" : sndOwed <= 0 ? "paid" : fin.sndp > 0 ? "partial" : "unpaid";
  const tzOwed = tzt - (fin.tz || 0);
  const tzStatus = !tzt ? "na" : tzOwed <= 0 ? "paid" : fin.tz > 0 ? "partial" : "unpaid";

  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 4 };
  const crewIconBtn = { flexShrink: 0, width: 34, height: 34, borderRadius: 8, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center" };

  const evType = type === "Other" ? (customType || "Event") : type;
  const autoTitle = celeb.last.trim() ? `${celeb.last.trim()} — ${evType}` : (ev.title || "New booking");

  const tabs = ["celeb", "details", "finance", "songs"];
  const tabLabels = { celeb: "Celebrants", details: "Details", finance: "Finances", songs: "Songs & Notes" };
  const tabIdx = tabs.indexOf(tab);
  const isLastTab = tabIdx === tabs.length - 1;
  const continueLabel = { celeb: "Continue to Details →", details: "Continue to Finances →", finance: "Continue to Songs & Notes →" };

  // A brand-new booking shouldn't be auto-saved into the live events list until the user
  // has actually entered something — otherwise opening "+ New Booking" and immediately
  // closing it would litter the dashboard with empty drafts.
  const hasContent = celeb.last.trim() || celeb.first.trim() || customType.trim() || hall || kb || snd ||
    songs.trim() || notes.trim() || dateISO || tags.length > 0 || crew.length > 0 || (fin.tot || 0) > 0;

  const [savedFlash, setSavedFlash] = useState(false);
  const flashSaved = () => { setSavedFlash(true); setTimeout(() => setSavedFlash(false), 1400); };

  const buildOut = () => {
    const out = { ...ev, type, customType, hall, ref, refSource, kb, snd, songs, notes, tags, celeb, crew, title: autoTitle, fin: { ...fin, my: myShare } };
    // Date is derived from dateISO on EVERY save (new or existing), so rescheduling
    // a booking updates the display date, calendar placement, and monthly analytics.
    out.dateISO = dateISO;
    if (dateISO) {
      const dt = new Date(dateISO + "T00:00:00");
      out.date = dt.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
      out.ym = dateISO.slice(0, 7);
      out.year = dt.getFullYear();
    } else if (isNew) {
      out.date = "Date TBD"; out.ym = ""; out.year = new Date().getFullYear();
    }
    return out;
  };

  // Persists current field values to the parent's events list WITHOUT closing the modal.
  // Called whenever the user moves between sections, so nothing is ever lost.
  const maybeSaveProgress = () => {
    if (!onAutoSave) return false;
    if (isNew && !hasContent) return false;
    onAutoSave(buildOut());
    return true;
  };

  const goNext = () => {
    if (maybeSaveProgress()) flashSaved();
    if (!isLastTab) setTab(tabs[tabIdx + 1]);
  };
  const goBack = () => { if (tabIdx > 0) setTab(tabs[tabIdx - 1]); };
  const jumpTo = (t) => {
    if (t === tab) return;
    if (maybeSaveProgress()) flashSaved();
    setTab(t);
  };

  const handleFinalSave = () => { onSave(buildOut()); };
  const handlePrimaryClick = () => { isLastTab ? handleFinalSave() : goNext(); };
  // Backdrop click, ✕, and the bottom Close button all funnel through here so closing the
  // modal any way never silently discards edits to a real or in-progress booking.
  const handleCloseRequest = () => { maybeSaveProgress(); onClose(); };
  const isMobile = useIsMobile();

  return (
    <div onClick={e => { if (e.target === e.currentTarget) handleCloseRequest(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 100, borderRadius: isMobile ? 0 : 12, padding: isMobile ? 0 : 20, overflowY: "auto" }}>
      <div style={{
        background: "#ffffff", borderRadius: isMobile ? 0 : 12, width: isMobile ? "100%" : 620, minHeight: isMobile ? "100%" : "auto", border: isMobile ? "none" : "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)",
        "--color-background-primary": "#ffffff",
        "--color-background-secondary": "#f5f4ef",
        "--color-background-tertiary": "#eceae3",
        "--color-text-primary": "#1f1e1c",
        "--color-text-secondary": "#56544e",
        "--color-text-tertiary": "#86847d",
        "--color-border-tertiary": "rgba(0,0,0,0.10)",
        "--color-border-secondary": "rgba(0,0,0,0.20)",
      }}>
        <div style={{ padding: "16px 20px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 15, fontWeight: 500, color: "var(--color-text-primary)" }}>{autoTitle}</div>
            {isNew && <div style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginTop: 1 }}>Name builds automatically from last name + event type</div>}
          </div>
          <button onClick={handleCloseRequest} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-tertiary)", fontSize: 18 }}>✕</button>
        </div>
        <div style={{ display: "flex", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
          {tabs.map(t => (
            <button key={t} onClick={() => jumpTo(t)}
              style={{ padding: "10px 18px", fontSize: 12, cursor: "pointer", border: "none", background: "none", color: tab === t ? "var(--color-text-primary)" : "var(--color-text-tertiary)", borderBottom: tab === t ? `2px solid ${GOLD}` : "2px solid transparent", fontWeight: tab === t ? 500 : 400, marginBottom: -0.5 }}>
              {tabLabels[t]}
            </button>
          ))}
        </div>
        <div style={{ padding: "16px 20px" }}>
          {tab === "celeb" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {contactSaved && <Alert type="success">✓ Saved to contacts — edit it anytime in the Contacts section.</Alert>}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><div style={lbl}>Last name</div><input value={celeb.last} onChange={e => updCeleb("last", e.target.value)} placeholder="e.g. Cohen" autoFocus={isNew} style={inputStyle} /></div>
                <div><div style={lbl}>Celebrants' first names</div><input value={celeb.first} onChange={e => updCeleb("first", e.target.value)} placeholder="e.g. Yossi & Rivka, or the bar mitzvah boy" style={inputStyle} /></div>
              </div>
              <div><div style={lbl}>Note</div><textarea value={celeb.note} onChange={e => updCeleb("note", e.target.value)} rows={2} placeholder="Anything to remember about the family…" style={{ ...inputStyle, minHeight: 48, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} /></div>
              <div>
                <div style={lbl}>Phone numbers</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {celeb.phones.map((p, i) => (
                    <div key={i} style={{ display: "flex", gap: 8 }}>
                      <input value={p.who} onChange={e => updPhone(i, "who", e.target.value)} placeholder="Belongs to…" style={{ ...inputStyle, flex: "0 0 38%" }} />
                      <input value={p.num} onChange={e => updPhone(i, "num", e.target.value)} type="tel" placeholder="Phone number" style={{ ...inputStyle, flex: 1 }} />
                    </div>
                  ))}
                </div>
              </div>
              <div><div style={lbl}>Email address</div><input value={celeb.email} onChange={e => updCeleb("email", e.target.value)} type="email" placeholder="name@example.com" style={inputStyle} /></div>
              <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>Save these people to your Contacts list.</span>
                <button onClick={() => setAddContactInit({ ...celeb, category: "Celebrants" })} style={{ padding: "7px 12px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "none", color: "var(--color-text-primary)", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>👤 Add to contacts</button>
              </div>
            </div>
          )}

          {tab === "details" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <div style={lbl}>Event type</div>
                <select value={type} onChange={e => setType(e.target.value)} style={inputStyle}>
                  {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              {type === "Other"
                ? <div><div style={lbl}>Describe the event</div><input value={customType} onChange={e => setCustomType(e.target.value)} placeholder="e.g. Camp kumzitz, Sheva brachos..." style={inputStyle} /></div>
                : <div><div style={lbl}>Date</div>
                    <input type="date" value={dateISO} onChange={e => setDateISO(e.target.value)} style={inputStyle} /></div>}
              <div><div style={lbl}>Referral category</div>
                <select value={refSource} onChange={e => setRefSource(e.target.value)} style={inputStyle}>
                  {REF_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div><div style={lbl}>Referral details</div><input value={ref} onChange={e => setRef(e.target.value)} placeholder="e.g. Reb Meir Levi, WhatsApp group name..." style={inputStyle} /></div>
              <div>
                <div style={lbl}>Hall / venue</div>
                <select value={hallNames.includes(hall) ? hall : (hall || "")} onChange={e => onHallChange(e.target.value)} style={inputStyle}>
                  {!hall && <option value="">Select a venue…</option>}
                  {hallOptions.map(h => <option key={h} value={h}>{h}</option>)}
                  <option value="__other__">+ Other (add new venue)…</option>
                </select>
              </div>
              {type === "Other" && <div><div style={lbl}>Date</div>
                <input type="date" value={dateISO} onChange={e => setDateISO(e.target.value)} style={inputStyle} /></div>}
              <div style={{ gridColumn: "1/-1" }}>
                <div style={lbl}>Tags</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {Object.keys(TAG_DEFS).map(t => {
                    const on = tags.includes(t);
                    const def = TAG_DEFS[t];
                    return (
                      <button key={t} onClick={() => toggleTag(t)}
                        style={{ fontSize: 11, padding: "5px 12px", borderRadius: 20, cursor: "pointer", fontWeight: 500, border: on ? "none" : "0.5px solid var(--color-border-secondary)", background: on ? def.bg : "transparent", color: on ? def.color : "var(--color-text-tertiary)" }}>
                        {on ? "✓ " : ""}{t}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ gridColumn: "1/-1", fontSize: 11, fontWeight: 500, color: "var(--color-text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 10, marginTop: 4 }}>🎹 Crew</div>
              <div><div style={lbl}>Keyboard player</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input value={kb} onChange={e => setKb(e.target.value)} style={inputStyle} />
                  <button title="Add to contacts" onClick={() => kb.trim() && setAddContactInit({ name: kb, category: "Keyboard player" })} style={crewIconBtn}>👤</button>
                </div>
              </div>
              <div><div style={lbl}>Sound technician</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input value={snd} onChange={e => setSnd(e.target.value)} style={inputStyle} />
                  <button title="Add to contacts" onClick={() => snd.trim() && setAddContactInit({ name: snd, category: "Sound technician" })} style={crewIconBtn}>👤</button>
                </div>
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                  <div style={lbl}>Crew members</div>
                  <button onClick={() => setCrewModal({ role: "", name: "" })} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 8, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "none", color: "var(--color-text-primary)" }}>+ Add crew member</button>
                </div>
                {crew.length === 0
                  ? <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", fontStyle: "italic" }}>None yet — add singers, drummers, an MC, etc. Each gets its own payment line in Finances.</div>
                  : <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {crew.map(m => (
                        <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-secondary)" }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{m.name || <span style={{ fontStyle: "italic", color: "var(--color-text-tertiary)" }}>(no name)</span>}</div>
                            <div style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{m.role || "Crew"}</div>
                          </div>
                          <button title="Add to contacts" onClick={() => m.name.trim() && setAddContactInit({ name: m.name, category: m.role.trim() || "Crew" })} style={crewIconBtn}>👤</button>
                          <button title="Edit" onClick={() => setCrewModal({ id: m.id, role: m.role, name: m.name })} style={crewIconBtn}>✎</button>
                          <button title="Remove" onClick={() => rmCrew(m.id)} style={{ ...crewIconBtn, color: "#A32D2D" }}>✕</button>
                        </div>
                      ))}
                    </div>}
              </div>
            </div>
          )}

          {tab === "finance" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <FinSection title="Client payment" icon="💰" badge={<FinBadge status={clientStatus} text={clientStatus === "paid" ? "Paid ✓" : clientStatus === "partial" ? `₪${clientOwed.toLocaleString()} due` : clientStatus === "unpaid" ? "Unpaid" : ""} />}>
                <FinRow label="Total event fee"><NIS value={fin.tot} onChange={v => upd("tot", v)} /></FinRow>
                <FinRow label="My share (auto)">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: "var(--color-text-primary)", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, padding: "6px 12px", minWidth: 96, textAlign: "center" }}>₪{myShare.toLocaleString()}</div>
                    <span style={{ fontSize: 10, color: "var(--color-text-tertiary)" }}>= total − keyboard{fin.same ? "" : " − sound"} fee</span>
                  </div>
                </FinRow>
                <FinRow label="Amount received"><NIS value={fin.rcv} onChange={v => upd("rcv", v)} /></FinRow>
                {myShare > 0 && (clientStatus === "paid"
                  ? <Alert type="success">✓ Fully paid — ₪{(fin.rcv||0).toLocaleString()} received.</Alert>
                  : clientStatus === "partial"
                  ? <Alert type="warning">⏱ Partial — received ₪{(fin.rcv||0).toLocaleString()}. Still owed: <strong>₪{clientOwed.toLocaleString()}</strong>.</Alert>
                  : <Alert type="warning">⚠ Nothing received yet. Full amount due: <strong>₪{myShare.toLocaleString()}</strong>.</Alert>)}
              </FinSection>

              <FinSection title={<span>Keyboard player{(kb && kb.trim() && kb.trim() !== "None") ? <> · {nameLink(kb)}</> : null}</span>} icon="🎹" badge={<FinBadge status={kbStatus} text={kbStatus === "paid" ? "Paid ✓" : kbStatus === "partial" ? `₪${kbOwed.toLocaleString()} owed` : kbStatus === "unpaid" ? "Unpaid" : "No fee"} />}>
                <FinRow label="Their fee"><NIS value={fin.kbf} onChange={v => upd("kbf", v)} /></FinRow>
                <FinRow label="Amount I paid"><NIS value={fin.kbp} onChange={v => upd("kbp", v)} /></FinRow>
                {fin.kbf > 0 && (kbStatus === "paid"
                  ? <Alert type="success">✓ Keyboard paid in full — ₪{(fin.kbp||0).toLocaleString()}.</Alert>
                  : kbStatus === "partial"
                  ? <Alert type="warning">⏱ Partial — paid ₪{(fin.kbp||0).toLocaleString()}. Still owe: <strong>₪{kbOwed.toLocaleString()}</strong>.</Alert>
                  : <Alert type="warning">⚠ Not paid yet. Due: <strong>₪{(fin.kbf||0).toLocaleString()}</strong>.</Alert>)}
              </FinSection>

              <FinSection title={<span>Sound technician{(!fin.same && snd && snd.trim() && !["None", "Self"].includes(snd.trim())) ? <> · {nameLink(snd)}</> : null}</span>} icon="🔊"
                extra={<label style={{ fontSize: 11, color: "var(--color-text-tertiary)", display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}><input type="checkbox" checked={fin.same} onChange={e => upd("same", e.target.checked)} style={{ margin: 0 }} /> Same as keyboard</label>}
                badge={!fin.same ? <FinBadge status={sndStatus} text={sndStatus === "paid" ? "Paid ✓" : sndStatus === "partial" ? `₪${sndOwed.toLocaleString()} owed` : sndStatus === "unpaid" ? "Unpaid" : "No fee"} /> : <FinBadge status="na" text="Same person" />}>
                {fin.same
                  ? <Alert type="info">ℹ Same person as keyboard — fee tracked above.</Alert>
                  : <>
                    <FinRow label="Their fee"><NIS value={fin.sndf} onChange={v => upd("sndf", v)} /></FinRow>
                    <FinRow label="Amount I paid"><NIS value={fin.sndp} onChange={v => upd("sndp", v)} /></FinRow>
                    {fin.sndf > 0 && (sndStatus === "paid"
                      ? <Alert type="success">✓ Sound paid in full — ₪{(fin.sndp||0).toLocaleString()}.</Alert>
                      : sndStatus === "partial"
                      ? <Alert type="warning">⏱ Partial — paid ₪{(fin.sndp||0).toLocaleString()}. Still owe: <strong>₪{sndOwed.toLocaleString()}</strong>.</Alert>
                      : <Alert type="warning">⚠ Not paid yet. Due: <strong>₪{(fin.sndf||0).toLocaleString()}</strong>.</Alert>)}
                  </>}
              </FinSection>

              {crew.map(m => {
                const owed = (Number(m.fee) || 0) - (Number(m.paid) || 0);
                const st = !m.fee ? "na" : owed <= 0 ? "paid" : m.paid > 0 ? "partial" : "unpaid";
                return (
                  <FinSection key={m.id} title={<span>{m.role || "Crew"}{m.name ? <> — {nameLink(m.name)}</> : null}</span>} icon="🎤" badge={<FinBadge status={st} text={st === "paid" ? "Paid ✓" : st === "partial" ? `₪${owed.toLocaleString()} owed` : st === "unpaid" ? "Unpaid" : "No fee"} />}>
                    <FinRow label="Their fee"><NIS value={m.fee} onChange={v => updCrew(m.id, "fee", v)} /></FinRow>
                    <FinRow label="Amount I paid"><NIS value={m.paid} onChange={v => updCrew(m.id, "paid", v)} /></FinRow>
                    {m.fee > 0 && (st === "paid"
                      ? <Alert type="success">✓ Paid in full — ₪{(m.paid || 0).toLocaleString()}.</Alert>
                      : st === "partial"
                      ? <Alert type="warning">⏱ Partial — paid ₪{(m.paid || 0).toLocaleString()}. Still owe: <strong>₪{owed.toLocaleString()}</strong>.</Alert>
                      : <Alert type="warning">⚠ Not paid yet. Due: <strong>₪{(m.fee || 0).toLocaleString()}</strong>.</Alert>)}
                  </FinSection>
                );
              })}

              <FinSection title={`${GOAL_SETTINGS.label} — ${GOAL_SETTINGS.pct}% of my share`} icon={GOAL_SETTINGS.icon} badge={<FinBadge status={tzStatus} text={tzStatus === "paid" ? "Done ✓" : tzStatus === "partial" ? `₪${tzOwed.toLocaleString()} left` : tzStatus === "unpaid" ? (GOAL_SETTINGS.isTzedaka ? "Not given" : "Not started") : ""} />}>
                <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Target: <strong style={{ color: "var(--color-text-primary)" }}>₪{tzt.toLocaleString()}</strong></div>
                <FinRow label={GOAL_SETTINGS.isTzedaka ? "Amount given" : "Amount saved"}>
                  <NIS value={fin.tz} onChange={v => upd("tz", v)} />
                  <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ flex: 1, height: 6, borderRadius: 3, background: "var(--color-border-tertiary)", overflow: "hidden" }}>
                      <div style={{ height: "100%", borderRadius: 3, background: "#1D9E75", width: tzPct + "%" }} />
                    </div>
                    <span style={{ fontSize: 11, color: "var(--color-text-tertiary)", minWidth: 30 }}>{tzPct}%</span>
                  </div>
                </FinRow>
                {!tzt ? <Alert type="info">ℹ Enter the total and crew fees above to calculate your {GOAL_SETTINGS.label.toLowerCase()} target.</Alert>
                  : tzStatus === "paid" ? <Alert type="success">{GOAL_SETTINGS.isTzedaka ? `❤️ Complete — ₪${(fin.tz||0).toLocaleString()} given. Tizku l'mitzvos!` : `🎉 Complete — ₪${(fin.tz||0).toLocaleString()} saved toward ${GOAL_SETTINGS.label}!`}</Alert>
                  : tzStatus === "partial" ? <Alert type="warning">⏱ Partial — {GOAL_SETTINGS.isTzedaka ? "gave" : "saved"} ₪{(fin.tz||0).toLocaleString()}. Still {GOAL_SETTINGS.isTzedaka ? "owe" : "need"}: <strong>₪{tzOwed.toLocaleString()}</strong>.</Alert>
                  : <Alert type="warning">⚠ Nothing {GOAL_SETTINGS.isTzedaka ? "given" : "saved"} yet. Target: <strong>₪{tzt.toLocaleString()}</strong>.</Alert>}
              </FinSection>
            </div>
          )}

          {tab === "songs" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[["Requested songs & artists", songs, setSongs, 80], ["Special notes / minhagim", notes, setNotes, 60]].map(([l, v, set, h]) => (
                <div key={l}><div style={lbl}>{l}</div>
                  <textarea value={v} onChange={e => set(e.target.value)} rows={3}
                    style={{ ...inputStyle, minHeight: h, resize: "vertical", lineHeight: 1.7, fontFamily: "inherit" }} /></div>
              ))}
              <div><div style={lbl}>Feedback received</div>
                <div style={{ fontSize: 13, color: ev.feedback ? "var(--color-text-primary)" : "var(--color-text-tertiary)", fontStyle: ev.feedback ? "normal" : "italic", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, padding: "7px 10px", minHeight: 50, lineHeight: 1.7 }}>
                  {ev.feedback || "No feedback yet."}</div></div>
            </div>
          )}
        </div>

        <div style={{ padding: "12px 20px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={handleCloseRequest} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "none", color: "var(--color-text-primary)" }}>Close</button>
            {tabIdx > 0 && <button onClick={goBack} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "none", color: "var(--color-text-secondary)" }}>← Back</button>}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {savedFlash && <span style={{ fontSize: 11, color: "#1D9E75" }}>✓ Saved</span>}
            {!isNew && <button onClick={() => onAskAI(ev)} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "none", background: NAVY, color: "#fff" }}>Ask AI ↗</button>}
            {!ev.cancelled && <button onClick={handlePrimaryClick} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "none", background: GOLD, color: "#fff" }}>{isLastTab ? (isNew ? "Add booking" : "Save changes") : continueLabel[tab]}</button>}
          </div>
        </div>

        {showVenue && (
          <VenueModal venue={{}} isNew onClose={() => setShowVenue(false)} onSave={(v) => { onAddVenue(v); setHall(v.name); setShowVenue(false); }} />
        )}
        {addContactInit && <ContactFormModal initial={addContactInit} chooseCategory={false} fromBooking categories={categories} onAddCategory={onAddCategory} onClose={() => setAddContactInit(null)} onSave={(info) => { onAddContact && onAddContact(infoToContact(info)); setAddContactInit(null); setContactSaved(true); }} />}
        {crewModal && <CrewModal initial={crewModal} onClose={() => setCrewModal(null)} onSave={saveCrew} />}
      </div>
    </div>
  );
}

// Popup for adding / editing one crew member
function CrewModal({ initial, onClose, onSave }) {
  const [role, setRole] = useState(initial.role || "");
  const [name, setName] = useState(initial.name || "");
  const lbl = { fontSize: 11, color: "#86847d", marginBottom: 4 };
  const fld = { ...inputStyle, background: "#f5f4ef", color: "#1f1e1c", border: "0.5px solid rgba(0,0,0,0.20)" };
  const canSave = role.trim() || name.trim();
  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 250, borderRadius: 12, padding: 20, overflowY: "auto" }}>
      <div style={{ background: "#ffffff", borderRadius: 12, width: 420, border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)", overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: "0.5px solid rgba(0,0,0,0.10)", fontSize: 14, fontWeight: 500, color: "#1f1e1c", display: "flex", alignItems: "center", gap: 6 }}>🎤 {initial.id ? "Edit crew member" : "Add a crew member"}</div>
        <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div><div style={lbl}>Title / role</div><input value={role} autoFocus onChange={e => setRole(e.target.value)} placeholder="e.g. Additional singer, Drummer, MC" style={fld} /></div>
          <div><div style={lbl}>Name</div><input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" style={fld} onKeyDown={e => { if (e.key === "Enter" && canSave) onSave({ id: initial.id, role: role.trim(), name: name.trim() }); }} /></div>
          <div style={{ fontSize: 11, color: "#86847d", fontStyle: "italic" }}>They'll get their own payment line in Finances. You can add them to your contacts from the crew list.</div>
        </div>
        <div style={{ padding: "12px 18px", borderTop: "0.5px solid rgba(0,0,0,0.10)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: "pointer", border: "0.5px solid rgba(0,0,0,0.20)", background: "none", color: "#1f1e1c" }}>Cancel</button>
          <button onClick={() => onSave({ id: initial.id, role: role.trim(), name: name.trim() })} disabled={!canSave} style={{ padding: "7px 14px", borderRadius: 8, fontSize: 12, cursor: canSave ? "pointer" : "not-allowed", border: "none", background: canSave ? GOLD : "#d8d6cf", color: "#fff" }}>{initial.id ? "Save" : "Add crew member"}</button>
        </div>
      </div>
    </div>
  );
}

function FinSection({ title, icon, badge, extra, children }) {
  return (
    <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden" }}>
      <div style={{ padding: "10px 14px", background: "var(--color-background-secondary)", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
        <div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", display: "flex", alignItems: "center", gap: 6 }}>{icon} {title}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>{extra}{badge}</div>
      </div>
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>{children}</div>
    </div>
  );
}

function FinRow({ label, children }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ fontSize: 12, color: "var(--color-text-secondary)", width: 130, flexShrink: 0 }}>{label}</div>{children}</div>;
}

// ── AI Chat ───────────────────────────────────────────────────────────────────
// Builds the assistant's context FRESH from your real, current data every time a
// message is sent — never hardcoded — so answers reflect what's actually in the CRM.
function buildSystemPrompt(events, contacts, venues, profile) {
  const name = profile?.first || "the user";
  const biz = profile?.business || "their music business";
  const base = `You are an AI assistant inside a CRM for ${name} (${biz}), a singer who performs at Jewish weddings, bar mitzvahs and related simchas, mostly for the Charedi/Frum community in Israel.`;
  const langRule = `LANGUAGE RULE (strict): Detect the language of the user's latest message and reply ONLY in that exact language. If the user writes in English, reply entirely in English. If the user writes in Hebrew, reply entirely in Hebrew. Never switch languages or mix them, regardless of the Jewish/Hebrew subject matter. Hebrew terms used as proper nouns (e.g. tzedaka, chuppah, niggun) do not count as the user writing in Hebrew — judge by the sentence language.`;

  if (!events || events.length === 0) {
    return `${base} There are currently no bookings, contacts, or venues saved in the CRM yet — it's a fresh, empty setup. If asked about bookings or finances, say there's no data yet and offer to help once some has been added. Be concise.\n\n${langRule}`;
  }

  // Cancelled bookings are kept in the CRM but excluded from all money math —
  // the AI should never report a cancelled booking's balance as still owed.
  const activeEvs = events.filter(e => !e.cancelled);
  const cancelledEvs = events.filter(e => e.cancelled);

  let pendingTotal = 0, crewTotal = 0, goalTotal = 0;
  const refMap = {};
  const lines = [];
  activeEvs.forEach(ev => {
    const my = myShareOf(ev);
    const owed = Math.max(0, my - (ev.fin.rcv || 0));
    const crewO = crewOwed(ev);
    const goalO = Math.max(0, goalAmountOf(my) - (ev.fin.tz || 0));
    pendingTotal += owed; crewTotal += crewO; goalTotal += goalO;
    const src = ev.refSource || "Other";
    refMap[src] = refMap[src] || { bookings: 0, income: 0 };
    refMap[src].bookings += 1; refMap[src].income += (ev.fin.rcv || 0);
    const bits = [];
    if (owed > 0) bits.push(`client owes ₪${owed.toLocaleString()}`);
    if (crewO > 0) bits.push(`crew owed ₪${crewO.toLocaleString()}`);
    if (goalO > 0) bits.push(`${GOAL_SETTINGS.label.toLowerCase()} ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"} ₪${goalO.toLocaleString()}`);
    if (ev.tags && ev.tags.length) bits.push(`tags: ${ev.tags.join(", ")}`);
    if (bits.length) lines.push(`${ev.title} (${fmtDate(ev.date)}): ${bits.join(", ")}`);
  });
  const refSummary = Object.entries(refMap).sort((a, b) => b[1].income - a[1].income)
    .map(([src, d]) => `${src}: ${d.bookings} booking${d.bookings === 1 ? "" : "s"}, ₪${d.income.toLocaleString()} collected`).join("; ");

  return `${base}

LIVE DATA SNAPSHOT (current as of this conversation — ${activeEvs.length} active booking${activeEvs.length === 1 ? "" : "s"}${cancelledEvs.length ? `, plus ${cancelledEvs.length} cancelled (excluded from all totals): ${cancelledEvs.map(e => e.title).join(", ")}` : ""}):
Outstanding client balances: ₪${pendingTotal.toLocaleString()}. Outstanding crew payments: ₪${crewTotal.toLocaleString()}. ${GOAL_SETTINGS.label} still ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"}: ₪${goalTotal.toLocaleString()} (at ${GOAL_SETTINGS.pct}% of received income).
Referral sources: ${refSummary || "none recorded yet"}.
Saved venues: ${(venues || []).map(v => v.name).join(", ") || "none yet"}.
Saved contacts: ${(contacts || []).map(c => c.name).join(", ") || "none yet"}.

Per-booking detail (only bookings with money still due, or notable tags, are listed):
${lines.join("\n") || "No bookings currently have outstanding balances."}

Answer using ONLY this data. If something isn't covered above, say you don't have that detail rather than guessing. Be concise.

${langRule}`;
}

// ── AI provider config ──────────────────────────────────────────────────────
// "claude" calls Anthropic directly and needs NO key — Claude.ai artifacts proxy
// that one endpoint for you automatically. That's why it's the default and why it
// works the moment you open this preview.
// "gemini" calls Google's API directly from the browser, which means a real API
// key has to live in this file. That key would be visible to anyone who opens
// dev tools on the page — fine for your own private testing, NOT safe once this
// CRM is hosted somewhere Moshe or anyone else can open it.
// "backend" posts to your own server endpoint instead, which holds the real key
// as a secret. Use this once you actually deploy — see api-chat.js.
const AI_PROVIDER = "gemini"; // "claude" | "gemini" | "backend"
const GEMINI_API_KEY = ""; // ← get a free key at https://aistudio.google.com/apikey and paste it here for local testing only
const GEMINI_MODEL = "gemini-2.5-flash"; // swap to "gemini-3.5-flash" etc. as newer models come out
const CLAUDE_ENDPOINT = "https://api.anthropic.com/v1/messages";
const BACKEND_ENDPOINT = "/api/chat";

async function callAI(system, userMsg) {
  if (AI_PROVIDER === "gemini") {
    if (!GEMINI_API_KEY) return { error: "No Gemini API key set yet. Get a free key at https://aistudio.google.com/apikey, then paste it into GEMINI_API_KEY near the top of this file (search for AI_PROVIDER)." };
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: userMsg }] }] }),
    });
    const data = await res.json();
    return { text: data.candidates?.[0]?.content?.parts?.[0]?.text, error: data.error?.message };
  }
  if (AI_PROVIDER === "backend") {
    const res = await fetch(BACKEND_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system, message: userMsg }),
    });
    const data = await res.json();
    return { text: data.text, error: data.error };
  }
  const res = await fetch(CLAUDE_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1000, system, messages: [{ role: "user", content: userMsg }] }),
  });
  const data = await res.json();
  return { text: data.content?.[0]?.text, error: data.error?.message };
}

function AIChat({ chatId, initialMsg, events, contacts, venues, profile }) {
  const [msgs, setMsgs] = useState([{ role: "ai", text: initialMsg }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const send = async (text) => {
    if (!text.trim()) return;
    const userMsg = text.trim();
    setMsgs(m => [...m, { role: "user", text: userMsg }]);
    setInput("");
    setLoading(true);
    try {
      const sys = buildSystemPrompt(events, contacts, venues, profile);
      const { text: replyText, error } = await callAI(sys, userMsg);
      setMsgs(m => [...m, { role: "ai", text: replyText || error || "Error getting response." }]);
    } catch { setMsgs(m => [...m, { role: "ai", text: "Connection error. Please try again." }]); }
    setLoading(false);
  };

  const quickBtns = chatId === "dash"
    ? [["Who still owes me money?", "Who owes me? ↗"], [`How much ${GOAL_SETTINGS.label.toLowerCase()} do I still ${GOAL_SETTINGS.isTzedaka ? "owe" : "need to set aside"}?`, `${GOAL_SETTINGS.label} status ↗`], ["Which referral source brings the most income?", "Best referrals ↗"]]
    : [["Who still owes me money and from which events?", "Who owes me? ↗"], ["Which referral source brings the most bookings and income?", "Best referrals ↗"], [`How much ${GOAL_SETTINGS.label.toLowerCase()} do I still need to ${GOAL_SETTINGS.isTzedaka ? "give" : "set aside"}?`, `${GOAL_SETTINGS.label} ${GOAL_SETTINGS.isTzedaka ? "owed" : "remaining"} ↗`], ["What are the most requested songs?", "Top songs ↗"]];

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
      <div style={{ padding: "12px 14px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, ...(chatId === "dash" ? { flex: 1, maxHeight: 200 } : { maxHeight: 460, minHeight: 90 }) }}>
        {msgs.map((m, i) => (
          <div key={i} style={{ maxWidth: "85%", alignSelf: m.role === "ai" ? "flex-start" : "flex-end" }}>
            {m.role === "ai" && <div style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginBottom: 3 }}>Moshe Bell AI</div>}
            <div style={{ padding: "8px 11px", borderRadius: m.role === "ai" ? "4px 12px 12px 12px" : "12px 4px 12px 12px", fontSize: 12, lineHeight: 1.5, background: m.role === "ai" ? "var(--color-background-secondary)" : NAVY, color: m.role === "ai" ? "var(--color-text-primary)" : "#fff", border: m.role === "ai" ? "0.5px solid var(--color-border-tertiary)" : "none" }}
              dangerouslySetInnerHTML={{ __html: m.text.replace(/\n/g, "<br>") }} />
          </div>
        ))}
        {loading && <div style={{ alignSelf: "flex-start", maxWidth: "85%" }}><div style={{ fontSize: 10, color: "var(--color-text-tertiary)", marginBottom: 3 }}>Moshe Bell AI</div><div style={{ padding: "10px 14px", borderRadius: "4px 12px 12px 12px", background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-tertiary)", fontSize: 12 }}>Thinking...</div></div>}
      </div>
      <div style={{ padding: "8px 12px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 6, flexWrap: "wrap" }}>
        {quickBtns.map(([q, label]) => (
          <button key={q} onClick={() => send(q)} style={{ fontSize: 10, border: "0.5px solid var(--color-border-secondary)", borderRadius: 20, padding: "3px 10px", cursor: "pointer", color: "var(--color-text-secondary)", background: "none", whiteSpace: "nowrap" }}>{label}</button>
        ))}
      </div>
      <div style={{ padding: "10px 12px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 8 }}>
        <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") send(input); }}
          placeholder="Ask anything..." style={{ flex: 1, border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, padding: "7px 10px", fontSize: 12, background: "var(--color-background-secondary)", color: "var(--color-text-primary)", outline: "none" }} />
        <button onClick={() => send(input)} style={{ background: NAVY, color: "#fff", border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer", fontSize: 12 }}>↑</button>
      </div>
    </div>
  );
}

function Panel({ title, icon, action, children, hideHeader }) {
  return (
    <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden" }}>
      {!hideHeader && (
        <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)", display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: GOLD }}>{icon}</span>{title}</div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

// Large page heading, top-left
function PageHeading({ icon, title, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
      <span style={{ fontSize: 26, lineHeight: 1 }}>{icon}</span>
      <div style={{ fontSize: 24, fontWeight: 600, color: "var(--color-text-primary)" }}>{title}</div>
      {right && <div style={{ marginLeft: "auto" }}>{right}</div>}
    </div>
  );
}

function StatCard({ label, value, sub, subColor }) {
  return (
    <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: "14px 16px" }}>
      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 500, color: "var(--color-text-primary)" }}>{value}</div>
      <div style={{ fontSize: 11, color: subColor || "var(--color-text-tertiary)", marginTop: 3 }}>{sub}</div>
    </div>
  );
}

// Clickable framed stat tile — expands its category of finance alerts when tapped
function StatTile({ icon, label, value, sub, subColor, accent, count, active, onClick }) {
  return (
    <div onClick={onClick}
      style={{
        position: "relative", cursor: "pointer",
        background: "var(--color-background-primary)",
        border: active ? `1.5px solid ${accent}` : "1px solid #1f1e1c",
        borderRadius: 12, padding: "14px 16px",
        boxShadow: active ? `0 3px 14px ${accent}26` : "0 1px 2px rgba(0,0,0,0.03)",
        transition: "border-color 0.15s, box-shadow 0.15s, transform 0.15s",
      }}
      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-1px)"; if (!active) e.currentTarget.style.borderColor = "#000"; }}
      onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; if (!active) e.currentTarget.style.borderColor = "#1f1e1c"; }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 26, height: 26, borderRadius: 7, background: accent + "1A", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>{icon}</span>
          <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{label}</span>
        </div>
        {count > 0 && <span style={{ fontSize: 10, fontWeight: 600, color: accent, background: accent + "1A", borderRadius: 20, padding: "1px 7px" }}>{count}</span>}
      </div>
      <div style={{ fontSize: 22, fontWeight: 500, color: "var(--color-text-primary)" }}>{value}</div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
        <span style={{ fontSize: 11, color: subColor || "var(--color-text-tertiary)" }}>{sub}</span>
        {count > 0 && (
          <span style={{ fontSize: 10.5, color: accent, fontWeight: 500, display: "flex", alignItems: "center", gap: 3 }}>
            {active ? "Hide" : "View"}
            <span style={{ display: "inline-block", transform: active ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.15s" }}>▾</span>
          </span>
        )}
      </div>
    </div>
  );
}

const tooltipStyle = { background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, fontSize: 12 };

// ── Analytics view ────────────────────────────────────────────────────────────
function Analytics({ events }) {
  const [mode, setMode] = useState("monthly");
  const monthly = monthlyIncome(events);
  const yearMap = {};
  events.forEach(ev => { if (ev.fin.rcv > 0) yearMap[ev.year] = (yearMap[ev.year] || 0) + ev.fin.rcv; });
  const yearly = Object.keys(yearMap).sort().map(y => ({ label: String(y), income: yearMap[y] }));
  const data = mode === "monthly" ? monthly : yearly;

  const typeMap = {};
  events.forEach(ev => { if (ev.fin.rcv > 0) { const t = typeLabel(ev); typeMap[t] = (typeMap[t] || 0) + ev.fin.rcv; } });
  const typeData = Object.keys(typeMap).map(t => ({ name: t, value: typeMap[t] }));
  const COLORS = ["#7F77DD", "#D4537E", "#1D9E75", "#EF9F27", "#888"];

  const totalCollected = events.reduce((s, e) => s + e.fin.rcv, 0);
  const paidEventCount = events.filter(e => e.fin.rcv > 0).length;
  const avgPerEvent = paidEventCount ? Math.round(totalCollected / paidEventCount) : 0;
  const bestMonth = monthly.reduce((b, m) => m.income > (b?.income || 0) ? m : b, null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <StatCard label="Total collected" value={`₪${totalCollected.toLocaleString()}`} sub="All time" />
        <StatCard label="Avg. per paid event" value={`₪${avgPerEvent.toLocaleString()}`} sub="My share" />
        <StatCard label="Best month" value={bestMonth ? bestMonth.label : "—"} sub={bestMonth ? `₪${bestMonth.income.toLocaleString()}` : ""} subColor="#1D9E75" />
      </div>

      <Panel title="Income over time" icon="📈" action={
        <div style={{ display: "flex", gap: 4 }}>
          {["monthly", "yearly"].map(m => (
            <button key={m} onClick={() => setMode(m)} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 20, cursor: "pointer", border: mode === m ? "none" : "0.5px solid var(--color-border-secondary)", background: mode === m ? NAVY : "transparent", color: mode === m ? "#fff" : "var(--color-text-secondary)", textTransform: "capitalize" }}>{m}</button>
          ))}
        </div>
      }>
        <div style={{ padding: "16px 12px 8px", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            {mode === "monthly" ? (
              <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-tertiary)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} tickFormatter={v => `₪${v / 1000}k`} />
                <Tooltip contentStyle={tooltipStyle} formatter={v => `₪${v.toLocaleString()}`} />
                <Line type="monotone" dataKey="income" stroke={GOLD} strokeWidth={2.5} dot={{ fill: GOLD, r: 4 }} name="Collected" />
              </LineChart>
            ) : (
              <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-tertiary)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} tickFormatter={v => `₪${v / 1000}k`} />
                <Tooltip contentStyle={tooltipStyle} formatter={v => `₪${v.toLocaleString()}`} />
                <Bar dataKey="income" fill={NAVY} radius={[6, 6, 0, 0]} name="Collected" />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Income by event type" icon="🎵">
        <div style={{ padding: "16px 12px", height: 260, display: "flex" }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={typeData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={e => `${e.name}: ₪${(e.value/1000).toFixed(1)}k`} labelLine={false} style={{ fontSize: 11 }}>
                {typeData.map((e, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={v => `₪${v.toLocaleString()}`} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
}

// ── Referrals view ────────────────────────────────────────────────────────────
function Referrals({ events, onOpen }) {
  const srcMap = {};
  events.forEach(ev => {
    const s = ev.refSource || "Other";
    if (!srcMap[s]) srcMap[s] = { source: s, bookings: 0, income: 0 };
    srcMap[s].bookings += 1;
    srcMap[s].income += ev.fin.rcv;
  });
  const data = Object.values(srcMap).sort((a, b) => b.income - a.income);
  const best = data[0];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <StatCard label="Top source by income" value={best ? best.source : "—"} sub={best ? `₪${best.income.toLocaleString()}` : ""} subColor="#1D9E75" />
        <StatCard label="Total tracked sources" value={data.length} sub="Referral channels" />
        <StatCard label="Most bookings from" value={data.length ? [...data].sort((a, b) => b.bookings - a.bookings)[0].source : "—"} sub={data.length ? `${[...data].sort((a, b) => b.bookings - a.bookings)[0].bookings} bookings` : ""} />
      </div>

      <Panel title="Income by referral source" icon="📊">
        <div style={{ padding: "16px 12px 8px", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-tertiary)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} tickFormatter={v => `₪${v / 1000}k`} />
              <YAxis type="category" dataKey="source" width={120} tick={{ fontSize: 11, fill: "var(--color-text-secondary)" }} />
              <Tooltip contentStyle={tooltipStyle} formatter={v => `₪${v.toLocaleString()}`} />
              <Bar dataKey="income" fill={GOLD} radius={[0, 6, 6, 0]} name="Income" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Source breakdown" icon="🔗">
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead><tr>{["Source", "Bookings", "Income collected", "Avg. per booking"].map(h => (
            <th key={h} style={{ textAlign: "left", padding: "8px 16px", color: "var(--color-text-tertiary)", fontWeight: 500, borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 11 }}>{h}</th>
          ))}</tr></thead>
          <tbody>
            {data.map(d => (
              <tr key={d.source}>
                <td style={{ padding: "9px 16px", fontWeight: 500, color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>{d.source}</td>
                <td style={{ padding: "9px 16px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>{d.bookings}</td>
                <td style={{ padding: "9px 16px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>₪{d.income.toLocaleString()}</td>
                <td style={{ padding: "9px 16px", color: "var(--color-text-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>₪{d.bookings ? Math.round(d.income / d.bookings).toLocaleString() : 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

// ── Calendar view ─────────────────────────────────────────────────────────────
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Hebrew (Jewish) calendar. We read the Hebrew day-of-month as a plain number
// from Intl, then convert it to gematria letters ourselves — this works in every
// browser, instead of relying on the "nu-hebr" numbering system being installed.
const HEB_DAY_NUM = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric" });
const HEB_MONTH = new Intl.DateTimeFormat("he-u-ca-hebrew", { month: "long" });

// 3 → ג׳ , 15 → ט״ו , 22 → כ״ב  (days run 1–30)
function hebGematriaDay(n) {
  if (!n || n < 1 || n > 30) return "";
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
  const tens = ["", "י", "כ", "ל"]; // 10, 20, 30
  let letters;
  if (n === 15) letters = "טו";       // written ט״ו, not י-ה, to avoid a Divine Name
  else if (n === 16) letters = "טז";  // written ט״ז, not י-ו, for the same reason
  else letters = (tens[Math.floor(n / 10)] || "") + (ones[n % 10] || "");
  // single letter → geresh (׳); multiple letters → gershayim (״) before the last
  return letters.length === 1 ? letters + "׳" : letters.slice(0, -1) + "״" + letters.slice(-1);
}

const hebDay = (y, m, d) => {
  try { return hebGematriaDay(parseInt(HEB_DAY_NUM.format(new Date(y, m - 1, d)), 10)); }
  catch { return ""; }
};
const hebMonth = (y, m, d) => { try { return HEB_MONTH.format(new Date(y, m - 1, d)); } catch { return ""; } };

function calColor(ev) {
  if (ev.type === "Wedding") return { bg: "#EEEDFE", c: "#3C3489" };
  if (ev.type === "Chuppah only") return { bg: "#FBEAF0", c: "#72243E" };
  if (ev.type === "Bar Mitzvah") return { bg: "#E1F5EE", c: "#085041" };
  if (ev.type === "Lead") return { bg: "#FAEEDA", c: "#633806" };
  return { bg: "#f0efe8", c: "#5F5E5A" };
}

function Calendar({ events, onOpen, defaultMonth }) {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  // Always open on the current month (or an explicit defaultMonth) — landing on
  // whichever distant month happens to hold the last booking is disorienting.
  const [cur, setCur] = useState(defaultMonth || fallback);
  const [y, m] = cur.split("-").map(Number);
  const firstDow = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthName = new Date(y, m - 1, 1).toLocaleString("en", { month: "long", year: "numeric" });

  const hebStart = hebMonth(y, m, 1);
  const hebEnd = hebMonth(y, m, daysInMonth);
  const hebMonthRange = hebStart === hebEnd ? hebStart : `${hebStart} – ${hebEnd}`;

  const byDay = {};
  events.forEach(ev => {
    if (ev.ym !== cur) return;
    const dm = ev.dateISO ? parseInt(ev.dateISO.split("-")[2]) : (ev.date.match(/\d{1,2}/) ? parseInt(ev.date.match(/\d{1,2}/)[0]) : null);
    if (!dm) return;
    (byDay[dm] = byDay[dm] || []).push(ev);
  });

  const step = (dir) => {
    let mm = m + dir, yy = y;
    if (mm < 1) { mm = 12; yy--; } else if (mm > 12) { mm = 1; yy++; }
    setCur(`${yy}-${String(mm).padStart(2, "0")}`);
  };

  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length < 42) cells.push(null);
  const rows = [];
  for (let r = 0; r < 6; r++) rows.push(cells.slice(r * 7, r * 7 + 7));
  const visibleRows = rows[rows.length - 1].every(c => c === null) ? rows.slice(0, -1) : rows;

  const BORDER = "1px solid #d4d0c8";
  const CELL_H = 82;

  return (
    <div>
      {/* Month nav */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button onClick={() => step(-1)} style={{ background: "none", border: "1px solid #d4d0c8", borderRadius: 8, padding: "5px 14px", fontSize: 13, cursor: "pointer", color: "#666" }}>‹ Prev</button>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--color-text-primary)" }}>{monthName}</div>
          <div style={{ fontSize: 11, color: GOLD, marginTop: 2, direction: "rtl" }}>{hebMonthRange}</div>
        </div>
        <button onClick={() => step(1)} style={{ background: "none", border: "1px solid #d4d0c8", borderRadius: 8, padding: "5px 14px", fontSize: 13, cursor: "pointer", color: "#666" }}>Next ›</button>
      </div>

      {/* Calendar table */}
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", border: BORDER, borderRadius: 8, overflow: "hidden" }}>
        <thead>
          <tr style={{ background: "#f0ede6" }}>
            {DOW.map((d, i) => (
              <th key={d} style={{ border: BORDER, padding: "7px 4px", fontSize: 11, fontWeight: 700, textAlign: "center", color: i === 0 || i === 6 ? GOLD : "#666", letterSpacing: "0.03em" }}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row, ri) => (
            <tr key={ri}>
              {row.map((d, ci) => {
                const isToday = d !== null && `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` === todayStr;
                const dayEvents = d ? (byDay[d] || []) : [];
                const isWeekend = ci === 0 || ci === 6;
                const bg = isToday ? "#fffbf0" : d ? (isWeekend ? "#fafaf8" : "#ffffff") : "#f5f4f0";
                return (
                  <td key={ci} style={{ border: BORDER, verticalAlign: "top", height: CELL_H, padding: "5px 5px 4px", background: bg }}>
                    {d && (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                          <span style={{
                            fontSize: 12, fontWeight: isToday ? 800 : 500,
                            color: isToday ? "#fff" : isWeekend ? GOLD : "#444",
                            background: isToday ? GOLD : "transparent",
                            borderRadius: "50%", width: 22, height: 22,
                            display: "inline-flex", alignItems: "center", justifyContent: "center",
                            lineHeight: 1
                          }}>{d}</span>
                          <span style={{ fontSize: 9, color: "#aaa", direction: "rtl" }}>{hebDay(y, m, d)}</span>
                        </div>
                        {dayEvents.slice(0, 2).map(ev => {
                          const col = calColor(ev);
                          return (
                            <div key={ev.id} onClick={() => onOpen(ev)} title={`${ev.title}${ev.hall ? " · " + ev.hall : ""}`}
                              style={{ background: col.bg, color: col.c, fontSize: 9, fontWeight: 600, padding: "2px 5px", borderRadius: 4, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 2, lineHeight: 1.5 }}>
                              {ev.title.split("—")[0].trim()}
                            </div>
                          );
                        })}
                        {dayEvents.length > 2 && <div style={{ fontSize: 9, color: "#999", paddingLeft: 2 }}>+{dayEvents.length - 2} more</div>}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Legend */}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", paddingTop: 12 }}>
        {[["Wedding", "#7F77DD"], ["Chuppah only", "#D4537E"], ["Bar Mitzvah", "#1D9E75"], ["Lead", "#EF9F27"], ["Other", "#888"]].map(([l, c]) => (
          <div key={l} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#666" }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: c, flexShrink: 0, display: "inline-block" }} />{l}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Bookings view (list / calendar toggle) ─────────────────────────────────────
function BookingsView({ events, onOpen, onSave, sort, onSortChange }) {
  const [mode, setMode] = useState("list");
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null); // ev to cancel
  const active = events.filter(ev => !ev.cancelled);
  const cancelled = events.filter(ev => ev.cancelled);
  const handleUncancel = (ev) => onSave({ ...ev, cancelled: false, cancelledBy: "", cancelReason: "" });
  return (
    <>
      {cancelTarget && (
        <CancelConfirmModal ev={cancelTarget} onClose={() => setCancelTarget(null)}
          onConfirm={(updated) => { onSave(updated); setCancelTarget(null); }} />
      )}
      <Panel title={`All bookings${active.length ? ` (${active.length})` : ""}`} icon="📅" action={
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {mode === "list" && <SortSelect value={sort} onChange={onSortChange} />}
          <div style={{ display: "flex", gap: 4 }}>
            {[["list", "List"], ["calendar", "Calendar"]].map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 20, cursor: "pointer", border: mode === k ? "none" : "0.5px solid var(--color-border-secondary)", background: mode === k ? NAVY : "transparent", color: mode === k ? "#fff" : "var(--color-text-secondary)" }}>{l}</button>
            ))}
          </div>
        </div>
      }>
        {active.length === 0 && <div style={{ padding: "16px", fontSize: 13, color: "var(--color-text-tertiary)" }}>No active bookings yet. Tap "+ New Booking" to add one.</div>}
        {mode === "list"
          ? <div style={{ overflowY: "auto", maxHeight: 364 }}>
              {sortEvents(active, sort).map(ev => <EventRow key={ev.id} ev={ev} onClick={() => onOpen(ev)} onCancel={setCancelTarget} onUncancel={handleUncancel} daysInfo={<DaysPill ev={ev} />} />)}
            </div>
          : <div style={{ padding: "16px" }}><Calendar events={active} onOpen={onOpen} /></div>}
      </Panel>

      {cancelled.length > 0 && (
        <Panel title={`Cancelled (${cancelled.length})`} icon="🚫" action={
          <button onClick={() => setShowCancelled(s => !s)} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 20, cursor: "pointer", border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)" }}>
            {showCancelled ? "Hide ▲" : "Show ▼"}
          </button>
        }>
          {!showCancelled
            ? null
            : <div style={{ overflowY: "auto", maxHeight: 364 }}>
                {sortEvents(cancelled, sort).map(ev => <EventRow key={ev.id} ev={ev} onClick={() => onOpen(ev)} onUncancel={handleUncancel} />)}
              </div>
          }
        </Panel>
      )}
    </>
  );
}

// ── Venues view ───────────────────────────────────────────────────────────────
function Venues({ venues, events, onOpenVenue, onNewVenue }) {
  const countFor = (name) => events.filter(e => e.hall === name).length;
  return (
    <Panel title="Venues" icon="📍" action={<button onClick={onNewVenue} style={{ background: "none", border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, padding: "5px 10px", fontSize: 11, color: "var(--color-text-secondary)", cursor: "pointer" }}>+ Add venue</button>}>
      {venues.length === 0 && <div style={{ padding: "16px", fontSize: 13, color: "var(--color-text-tertiary)" }}>No venues yet. Add one here or from a booking's Hall / venue dropdown.</div>}
      {venues.map(v => {
        const n = countFor(v.name);
        const links = v.address ? mapLinks(v.address) : [];
        return (
          <div key={v.id || v.name} onClick={() => onOpenVenue(v)} style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", gap: 12, alignItems: "flex-start", cursor: "pointer" }}
            onMouseEnter={e => e.currentTarget.style.background = "var(--color-background-secondary)"}
            onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: "#EEEDFE", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>📍</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 500, color: "var(--color-text-primary)" }}>{v.name}</span>
                <span style={{ fontSize: 10, padding: "1px 8px", borderRadius: 20, background: "var(--color-background-secondary)", color: "var(--color-text-tertiary)", border: "0.5px solid var(--color-border-tertiary)" }}>{n} {n === 1 ? "event" : "events"}</span>
              </div>
              {v.official && v.official !== v.name && <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>{v.official}</div>}
              {v.address && <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginTop: 3 }}>📌 {v.address}</div>}
              {v.note && <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginTop: 3, fontStyle: "italic" }}>{v.note}</div>}
              {links.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }} onClick={e => e.stopPropagation()}>
                  {links.map(l => (
                    <a key={l.label} href={l.url} target="_blank" rel="noreferrer"
                      style={{ fontSize: 10, padding: "3px 8px", borderRadius: 20, border: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-secondary)", textDecoration: "none" }}>{l.icon} {l.label}</a>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </Panel>
  );
}

// ── My info / Account view ────────────────────────────────────────────────────
function AccountView({ profile, setProfile }) {
  const set = (k, v) => setProfile(p => ({ ...p, [k]: v }));
  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 4 };
  const fields = [
    ["first", "First name", "text", "e.g. Moshe"],
    ["last", "Last name", "text", "e.g. Bell"],
    ["business", "Business name", "text", "e.g. Moshe Bell Music"],
    ["phone", "Phone number", "tel", "e.g. 050-123-4567"],
    ["email", "Email address", "email", "e.g. name@email.com"],
    ["dob", "Date of birth", "date", ""],
  ];
  return (
    <Panel title="My info" icon="👤" hideHeader>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, maxWidth: 460 }}>
        {fields.map(([k, label, type, ph]) => (
          <div key={k}>
            <div style={lbl}>{label}{k === "business" ? "  ·  shown as your name across the app" : ""}</div>
            <input type={type} value={profile[k] || ""} placeholder={ph} onChange={e => set(k, e.target.value)} style={inputStyle} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ── Settings (sub-sidebar: My info / Time & date) ─────────────────────────────
function SettingsView({ profile, setProfile, settings, setSettings, onExport, onImport, onReset, storageOk }) {
  const [section, setSection] = useState("info");
  const isMobile = useIsMobile();
  const meta = { info: ["👤", "My info"], datetime: ["🕒", "Time & date"], goal: [GOAL_SETTINGS.icon, "Savings goal"], data: ["💾", "Backup & data"] };
  const items = [["info", "👤", "My info"], ["datetime", "🕒", "Time & date"], ["goal", GOAL_SETTINGS.icon, "Savings goal"], ["data", "💾", "Backup & data"]];
  return (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 14, alignItems: isMobile ? "stretch" : "flex-start" }}>
      <div style={isMobile
        ? { display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }
        : { width: 180, flexShrink: 0, background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden" }}>
        {items.map(([id, ic, label]) => (
          <button key={id} onClick={() => setSection(id)}
            style={isMobile
              ? { display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 20, cursor: "pointer", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0, border: section === id ? "none" : "0.5px solid var(--color-border-secondary)", background: section === id ? NAVY : "var(--color-background-primary)", color: section === id ? "#fff" : "var(--color-text-primary)", fontWeight: section === id ? 600 : 400 }
              : { display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "11px 14px", border: "none", borderBottom: "0.5px solid var(--color-border-tertiary)", cursor: "pointer", fontSize: 13, background: section === id ? "var(--color-background-secondary)" : "transparent", color: "var(--color-text-primary)", fontWeight: section === id ? 500 : 400 }}>
            <span>{ic}</span>{label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <PageHeading icon={meta[section][0]} title={meta[section][1]} />
        {section === "info" && <AccountView profile={profile} setProfile={setProfile} />}
        {section === "datetime" && <TimeDateSettings settings={settings} setSettings={setSettings} />}
        {section === "goal" && <GoalSettings settings={settings} setSettings={setSettings} />}
        {section === "data" && <DataSettings onExport={onExport} onImport={onImport} onReset={onReset} storageOk={storageOk} />}
      </div>
    </div>
  );
}

const GOAL_PRESETS = [
  { type: "tzedaka", icon: "❤️", label: "Tzedaka", blurb: "Charity, set aside from each booking" },
  { type: "vacation", icon: "🏖️", label: "Vacation fund", blurb: "Saved up toward your next trip" },
  { type: "savings", icon: "💰", label: "Savings", blurb: "General personal savings" },
  { type: "custom", icon: "🎯", label: "Custom", blurb: "Name your own goal" },
];

function GoalSettings({ settings, setSettings }) {
  const type = settings.goalType || "tzedaka";
  const pct = settings.goalPct ?? 20;
  const customLabel = type === "custom" ? (settings.goalLabel || "") : "";
  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 6 };

  const choosePreset = (p) => {
    setSettings(s => ({ ...s, goalType: p.type, goalIcon: p.icon, goalLabel: p.type === "custom" ? (s.goalType === "custom" ? s.goalLabel : "") : p.label }));
  };
  const setPct = (v) => {
    const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    setSettings(s => ({ ...s, goalPct: n }));
  };
  const setCustomLabel = (v) => setSettings(s => ({ ...s, goalLabel: v }));

  const exampleAmount = 5000;
  const exampleSet = Math.round(exampleAmount * (pct / 100));

  return (
    <Panel title="Savings goal" icon={GOAL_SETTINGS.icon} hideHeader>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 20, maxWidth: 560 }}>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
          Every booking can automatically set aside a percentage of your share toward a goal — tzedaka by default, but it can be a vacation fund, general savings, or anything else you choose. This replaces the fixed 20%.
        </div>
        <div>
          <div style={lbl}>What's it for?</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
            {GOAL_PRESETS.map(p => (
              <button key={p.type} onClick={() => choosePreset(p)}
                style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer", border: type === p.type ? `1.5px solid ${NAVY}` : "0.5px solid var(--color-border-secondary)", background: type === p.type ? "var(--color-background-secondary)" : "transparent" }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)" }}>{p.icon} {p.label}</div>
                <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>{p.blurb}</div>
              </button>
            ))}
          </div>
          {type === "custom" && (
            <div style={{ marginTop: 10 }}>
              <div style={lbl}>Goal name</div>
              <input value={customLabel} onChange={e => setCustomLabel(e.target.value)} placeholder="e.g. New keyboard, Emergency fund…" style={inputStyle} />
            </div>
          )}
        </div>
        <div>
          <div style={lbl}>Percentage of my share to set aside</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input type="range" min={0} max={100} value={pct} onChange={e => setPct(e.target.value)} style={{ flex: 1 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <input type="number" min={0} max={100} value={pct} onChange={e => setPct(e.target.value)} style={{ ...inputStyle, width: 64, textAlign: "right" }} />
              <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>%</span>
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 8 }}>
            Example: on a ₪{exampleAmount.toLocaleString()} share, you'd set aside <strong style={{ color: "var(--color-text-primary)" }}>₪{exampleSet.toLocaleString()}</strong> toward {GOAL_SETTINGS.label || "your goal"}.
          </div>
        </div>
      </div>
    </Panel>
  );
}

function DataSettings({ onExport, onImport, onReset, storageOk }) {
  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 6 };
  const btn = { padding: "9px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer", border: "none", background: NAVY, color: "#fff", display: "inline-flex", alignItems: "center", gap: 6 };
  const handleFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { const ok = onImport(JSON.parse(reader.result)); alert(ok ? "Backup restored." : "That file isn't a valid backup."); }
      catch (err) { alert("That file couldn't be read as a backup."); }
    };
    reader.readAsText(f);
    e.target.value = "";
  };
  const handleReset = () => {
    if (window.confirm("This permanently deletes every booking, venue, contact and reminder in this CRM. This can't be undone. Continue?")) {
      onReset();
      alert("All data cleared. The CRM is now empty and ready to use.");
    }
  };
  return (
    <Panel title="Backup & data" icon="💾" hideHeader>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 18, maxWidth: 560 }}>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)", lineHeight: 1.6 }}>
          {storageOk
            ? "Your bookings, contacts, venues, reminders and settings are saved automatically in this browser, so they stay after a refresh or closing the tab."
            : "Heads up: this preview can't save to the browser, so changes reset on refresh here. Once the app is hosted as a webpage, auto-save turns on by itself."}
        </div>
        <div>
          <div style={lbl}>Backup to a file</div>
          <button onClick={onExport} style={btn}>⬇ Download a backup</button>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 6 }}>Saves everything to one file. Keep it safe (e.g. upload it to Google Drive). You can restore from it anytime, or move it to a new device.</div>
        </div>
        <div>
          <div style={lbl}>Restore from a file</div>
          <label style={{ ...btn, background: "transparent", color: "var(--color-text-primary)", border: "0.5px solid var(--color-border-secondary)" }}>
            ⬆ Choose a backup file
            <input type="file" accept="application/json,.json" onChange={handleFile} style={{ display: "none" }} />
          </label>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 6 }}>This replaces the current data with the contents of the backup file.</div>
        </div>
        <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 18 }}>
          <div style={{ ...lbl, color: "#BA1B1B" }}>Danger zone</div>
          <button onClick={handleReset} style={{ ...btn, background: "#FCEBEB", color: "#791F1F", border: "0.5px solid #f0c9c9" }}>🗑 Clear all data</button>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 6 }}>Erases every booking, venue, contact and reminder so the CRM starts completely empty. Use this before handing the app off to a new user.</div>
        </div>
      </div>
    </Panel>
  );
}

function TimeDateSettings({ settings, setSettings }) {
  const set = (k, v) => setSettings(s => ({ ...s, [k]: v }));
  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 6 };
  const today = new Date();
  const preview = (fmt) => {
    const dd = String(today.getDate()).padStart(2, "0"), mm = String(today.getMonth() + 1).padStart(2, "0"), yy = today.getFullYear();
    return fmt === "mdy" ? `${mm}/${dd}/${yy}` : `${dd}/${mm}/${yy}`;
  };
  let tzNow = "";
  try { tzNow = new Date().toLocaleTimeString("en-GB", { timeZone: settings.tz, hour: "2-digit", minute: "2-digit" }); } catch (e) {}
  return (
    <Panel title="Time & date" icon="🕒" hideHeader>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 20, maxWidth: 540 }}>
        <div>
          <div style={lbl}>Time zone</div>
          <select value={settings.tz || ""} onChange={e => set("tz", e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
            {TIMEZONES.map(z => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </select>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 6 }}>Used to work out "today", days-left and overdue across the whole CRM.{tzNow ? ` Current time here: ${tzNow}.` : ""}</div>
        </div>
        <div>
          <div style={lbl}>Date format</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[["mdy", "United States", "MM/DD/YYYY"], ["dmy", "Europe / Israel", "DD/MM/YYYY"]].map(([v, t, sub]) => (
              <button key={v} onClick={() => set("dateFmt", v)}
                style={{ flex: 1, textAlign: "left", padding: "12px 14px", borderRadius: 10, cursor: "pointer", border: settings.dateFmt === v ? `1.5px solid ${NAVY}` : "0.5px solid var(--color-border-secondary)", background: settings.dateFmt === v ? "var(--color-background-secondary)" : "transparent" }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)" }}>{t}</div>
                <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>{sub}</div>
                <div style={{ fontSize: 13, color: NAVY, marginTop: 8, fontWeight: 500 }}>{preview(v)}</div>
              </button>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 6 }}>Applied to every date shown across the CRM.</div>
        </div>
      </div>
    </Panel>
  );
}

// ── Search overlay ────────────────────────────────────────────────────────────
function SearchGroup({ label, children }) {
  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "#86847d", padding: "8px 16px 4px" }}>{label}</div>
      {children}
    </div>
  );
}

function SearchRow({ onClick, title, sub, right }) {
  return (
    <div onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", cursor: "pointer" }}
      onMouseEnter={e => e.currentTarget.style.background = "#f5f4ef"}
      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: "#1f1e1c", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
        {sub && <div style={{ fontSize: 11, color: "#86847d", marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>}
      </div>
      {right && <span style={{ fontSize: 10, color: "#86847d", flexShrink: 0 }}>{right}</span>}
    </div>
  );
}

function SearchOverlay({ events, venues, contacts, onOpenEvent, onGoView, onClose }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const match = (...parts) => parts.filter(Boolean).join(" ").toLowerCase().includes(query);
  const eventHits = query ? events.filter(e => match(e.title, e.hall, e.songs, e.notes, e.ref, typeLabel(e), e.kb, e.snd, (e.tags || []).join(" "), e.celeb ? [e.celeb.last, e.celeb.first, e.celeb.email, e.celeb.note, (e.celeb.phones || []).map(p => `${p.who} ${p.num}`).join(" ")].join(" ") : "")) : [];
  const contactHits = query ? contacts.filter(c => match(c.name, c.sub, c.badge, c.info ? [c.info.first, c.info.name, c.info.email, c.info.note, (c.info.phones || []).map(p => `${p.who} ${p.num}`).join(" ")].join(" ") : "")) : [];
  const venueHits = query ? venues.filter(v => match(v.name, v.official, v.address, v.note)) : [];
  const total = eventHits.length + contactHits.length + venueHits.length;

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 150, borderRadius: 12, padding: "56px 20px" }}>
      <div style={{
        background: "#ffffff", borderRadius: 12, width: 560, maxHeight: "82%", display: "flex", flexDirection: "column",
        border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)", overflow: "hidden",
      }}>
        <div style={{ padding: "13px 16px", borderBottom: "0.5px solid rgba(0,0,0,0.10)", display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 16 }}>🔍</span>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Escape") onClose(); }}
            placeholder="Search bookings, venues, contacts, songs, notes…"
            style={{ flex: 1, border: "none", outline: "none", fontSize: 14, background: "transparent", color: "#1f1e1c" }} />
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#86847d", fontSize: 16 }}>✕</button>
        </div>
        <div style={{ overflowY: "auto", padding: query ? "6px 0 10px" : "30px 16px" }}>
          {!query && <div style={{ textAlign: "center", color: "#86847d", fontSize: 13 }}>Start typing to search across everything in your CRM.</div>}
          {query && total === 0 && <div style={{ textAlign: "center", color: "#86847d", fontSize: 13, padding: "20px 0" }}>No matches for “{q}”.</div>}

          {eventHits.length > 0 && (
            <SearchGroup label={`Bookings (${eventHits.length})`}>
              {eventHits.map(e => <SearchRow key={e.id} onClick={() => onOpenEvent(e)} title={e.title} sub={`${fmtDate(e.date)} · ${e.hall || "—"}`} right={typeLabel(e)} />)}
            </SearchGroup>
          )}
          {contactHits.length > 0 && (
            <SearchGroup label={`Contacts (${contactHits.length})`}>
              {contactHits.map(c => <SearchRow key={c.name} onClick={() => onGoView("contacts")} title={c.name} sub={c.sub} right={c.badge} />)}
            </SearchGroup>
          )}
          {venueHits.length > 0 && (
            <SearchGroup label={`Venues (${venueHits.length})`}>
              {venueHits.map(v => <SearchRow key={v.name} onClick={() => onGoView("venues")} title={v.name} sub={v.address || v.note || ""} right="" />)}
            </SearchGroup>
          )}
        </div>
      </div>
    </div>
  );
}

// Find the bookings linked to a contact — by family details for clients, or by crew name
function eventsForContact(c, events) {
  const info = c.info;
  if (info && info.category === "Celebrants") {
    const last = (info.last || "").trim().toLowerCase();
    const email = (info.email || "").trim().toLowerCase();
    const nums = (info.phones || []).map(p => (p.num || "").replace(/\D/g, "")).filter(Boolean);
    return events.filter(e => {
      const ec = e.celeb || {};
      if (last && (ec.last || "").trim().toLowerCase() === last) return true;
      if (email && (ec.email || "").trim().toLowerCase() === email) return true;
      const enums = (ec.phones || []).map(p => (p.num || "").replace(/\D/g, "")).filter(Boolean);
      if (nums.length && nums.some(n => enums.includes(n))) return true;
      if (last && e.title.toLowerCase().startsWith(last)) return true;
      return false;
    });
  }
  const nm = (info ? info.name : c.name) || "";
  return events.filter(e => e.kb === nm || e.snd === nm || (e.crew || []).some(cm => cm.name === nm));
}

function ContactModal({ contact, events, onClose, onOpenEvent, onFilterTag }) {
  const c = contact;
  const related = eventsForContact(c, events);
  const lbl = { fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 4 };
  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 120, borderRadius: 12, padding: 20, overflowY: "auto" }}>
      <div style={{
        background: "#ffffff", borderRadius: 12, width: 520, border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)",
        "--color-background-primary": "#ffffff", "--color-background-secondary": "#f5f4ef", "--color-background-tertiary": "#eceae3",
        "--color-text-primary": "#1f1e1c", "--color-text-secondary": "#56544e", "--color-text-tertiary": "#86847d",
        "--color-border-tertiary": "rgba(0,0,0,0.10)", "--color-border-secondary": "rgba(0,0,0,0.20)",
      }}>
        <div style={{ padding: "16px 20px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", background: c.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 500, color: c.color, flexShrink: 0 }}>{c.initials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 500, color: "var(--color-text-primary)" }}>{c.name}</div>
            <span onClick={() => onFilterTag && onFilterTag(c.badge)} title={`Show all ${c.badge}`} style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, background: c.badgeBg, color: c.badgeColor, cursor: "pointer" }}>{c.badge}</span>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-tertiary)", fontSize: 18 }}>✕</button>
        </div>
        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          {c.info ? (
            <>
              {c.info.category === "Celebrants" && c.info.first && <div><div style={lbl}>First names</div><div style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{c.info.first}</div></div>}
              <div><div style={lbl}>Phone numbers</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {c.info.phones.filter(p => p.num).length === 0 && <div style={{ fontSize: 13, color: "var(--color-text-tertiary)", fontStyle: "italic" }}>None on file</div>}
                  {c.info.phones.filter(p => p.num).map((p, i) => (
                    <div key={i} style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{p.who && <span style={{ color: "var(--color-text-tertiary)" }}>{p.who}: </span>}<a href={`tel:${p.num}`} style={{ color: "var(--color-text-primary)", textDecoration: "none" }}>{p.num}</a></div>
                  ))}
                </div>
              </div>
              {c.info.email && <div><div style={lbl}>Email</div><a href={`mailto:${c.info.email}`} style={{ fontSize: 13, color: "#3C3489", textDecoration: "none" }}>{c.info.email}</a></div>}
              {c.info.note && <div><div style={lbl}>Note</div><div style={{ fontSize: 13, color: "var(--color-text-secondary)", lineHeight: 1.6 }}>{c.info.note}</div></div>}
            </>
          ) : (
            <div><div style={lbl}>Details</div><div style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{c.sub}</div></div>
          )}

          <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              📅 Bookings with this contact <span style={{ fontWeight: 400, color: "var(--color-text-tertiary)" }}>({related.length})</span>
            </div>
            {related.length === 0
              ? <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", fontStyle: "italic", padding: "4px 0" }}>No bookings linked yet.</div>
              : <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, overflow: "hidden" }}>
                  {related.map(ev => <EventRow key={ev.id} ev={ev} onClick={() => onOpenEvent(ev)} />)}
                </div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// Revenue columns that can be analyzed
const REV_METRICS = {
  event: { label: "Bookings", kind: "list", color: GOLD },
  tot: { label: "Total event fee", value: e => e.fin.tot || 0, color: NAVY },
  my: { label: "My share", value: e => myShareOf(e), color: GOLD },
  rcv: { label: "Collected", value: e => e.fin.rcv || 0, color: "#1D9E75" },
  crew: { label: "Crew fees", value: e => crewFeesTotal(e), color: "#7F77DD" },
  tz: { label: "Tzedaka given", value: e => e.fin.tz || 0, color: "#D4537E" },
};

function AnalysisModal({ metricKey, events, onClose, onOpenEvent }) {
  const metric = REV_METRICS[metricKey];
  const metricLabel = metricKey === "tz" ? `${GOAL_SETTINGS.label} given` : metric.label;
  const valOf = metric.kind === "list" ? (e => myShareOf(e)) : metric.value;
  const color = metric.color || GOLD;
  const fmt = v => `₪${Number(v || 0).toLocaleString()}`;

  const monthMap = {};
  events.forEach(e => { if (!e.ym) return; monthMap[e.ym] = (monthMap[e.ym] || 0) + valOf(e); });
  const monthly = Object.keys(monthMap).sort().map(ym => { const [y, m] = ym.split("-"); return { label: `${MONTH_LABELS[m]} ${y.slice(2)}`, value: monthMap[ym] }; });

  const typeMap = {};
  events.forEach(e => { const t = typeLabel(e); typeMap[t] = (typeMap[t] || 0) + valOf(e); });
  const byType = Object.keys(typeMap).map(t => ({ name: t, value: typeMap[t] })).filter(d => d.value > 0).sort((a, b) => b.value - a.value);

  const rows = events.map(e => ({ e, v: valOf(e) })).filter(r => metric.kind === "list" ? true : r.v > 0).sort((a, b) => b.v - a.v);
  const contributing = rows.filter(r => r.v > 0).length;
  const total = rows.reduce((s, r) => s + r.v, 0);
  const avg = contributing ? Math.round(total / contributing) : 0;
  const best = monthly.reduce((b, m) => m.value > (b ? b.value : 0) ? m : b, null);
  const tip = { background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, fontSize: 12 };

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 130, borderRadius: 12, padding: 20, overflowY: "auto" }}>
      <div style={{
        background: "#ffffff", borderRadius: 12, width: 640, border: "0.5px solid #d8d6cf", boxShadow: "0 12px 40px rgba(0,0,0,0.3)",
        "--color-background-primary": "#ffffff", "--color-background-secondary": "#f5f4ef", "--color-background-tertiary": "#eceae3",
        "--color-text-primary": "#1f1e1c", "--color-text-secondary": "#56544e", "--color-text-tertiary": "#86847d",
        "--color-border-tertiary": "rgba(0,0,0,0.10)", "--color-border-secondary": "rgba(0,0,0,0.20)",
      }}>
        <div style={{ padding: "16px 20px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 16 }}>📊</span>
          <div style={{ fontSize: 15, fontWeight: 500, color: "var(--color-text-primary)", flex: 1 }}>{metricLabel} — analysis</div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-tertiary)", fontSize: 18 }}>✕</button>
        </div>
        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <StatCard label="Total" value={fmt(total)} sub="All bookings" />
            <StatCard label="Avg per booking" value={fmt(avg)} sub={`${contributing} booking${contributing === 1 ? "" : "s"}`} />
            <StatCard label="Best month" value={best ? best.label : "—"} sub={best ? fmt(best.value) : ""} subColor="#1D9E75" />
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", marginBottom: 6 }}>Month by month</div>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-tertiary)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} tickFormatter={v => `₪${v / 1000}k`} />
                  <Tooltip contentStyle={tip} itemStyle={{ color: "var(--color-text-primary)" }} formatter={v => fmt(v)} />
                  <Bar dataKey="value" fill={color} radius={[6, 6, 0, 0]} name={metricLabel} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", marginBottom: 6 }}>By event type</div>
            <div style={{ height: 40 + byType.length * 34 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byType} layout="vertical" margin={{ top: 0, right: 24, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-tertiary)" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "var(--color-text-tertiary)" }} tickFormatter={v => `₪${v / 1000}k`} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "var(--color-text-secondary)" }} />
                  <Tooltip contentStyle={tip} itemStyle={{ color: "var(--color-text-primary)" }} formatter={v => fmt(v)} />
                  <Bar dataKey="value" fill={color} radius={[0, 6, 6, 0]} name={metricLabel} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)", marginBottom: 6 }}>
              {metric.kind === "list" ? "All bookings" : "Where it comes from"} <span style={{ fontWeight: 400, color: "var(--color-text-tertiary)" }}>(click to open)</span>
            </div>
            <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, overflow: "hidden" }}>
              {rows.length === 0 && <div style={{ padding: "12px 16px", fontSize: 12, color: "var(--color-text-tertiary)", fontStyle: "italic" }}>Nothing to show yet.</div>}
              {rows.map(({ e, v }) => (
                <div key={e.id} onClick={() => onOpenEvent(e)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 16px", cursor: "pointer", borderBottom: "0.5px solid var(--color-border-tertiary)" }}
                  onMouseEnter={ev => ev.currentTarget.style.background = "var(--color-background-secondary)"}
                  onMouseLeave={ev => ev.currentTarget.style.background = "transparent"}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, color: "var(--color-text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.title}</div>
                    <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 1 }}>{fmtDate(e.date)} · {e.hall || "—"}</div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)", flexShrink: 0 }}>{fmt(v)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
// ── Persistence ───────────────────────────────────────────────────────────────
// All data is saved to the browser so nothing is lost on refresh. This works as
// soon as the app is hosted as HTML; in the sandbox preview the browser may block
// storage, in which case it safely falls back to memory for the session.
// To later sync to a real cloud backend (or mirror into Google Sheets), swap the
// bodies of loadData/saveData to call your own server endpoints — nothing else
// in the app needs to change.
const STORE_KEY = "singingcrm:v1";
const memStore = {};
function rawGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return (k in memStore) ? memStore[k] : null; } }
function rawSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { memStore[k] = v; } }
function rawRemove(k) { try { window.localStorage.removeItem(k); } catch (e) {} delete memStore[k]; }
function loadData() { try { const r = rawGet(STORE_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function saveData(d) { try { rawSet(STORE_KEY, JSON.stringify(d)); } catch (e) {} }
function storageWorks() { try { const t = "__sc" + Date.now(); window.localStorage.setItem(t, "1"); window.localStorage.removeItem(t); return true; } catch (e) { return false; } }

export default function App() {
  // Load the Tabler icon webfont so the sidebar icons render in this preview.
  useEffect(() => {
    const id = "tabler-icons-webfont";
    if (!document.getElementById(id)) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = "https://cdn.jsdelivr.net/npm/@tabler/icons-webfont/dist/tabler-icons.min.css";
      document.head.appendChild(link);
    }
  }, []);

  const [persisted] = useState(loadData);
  const [storageOk] = useState(storageWorks);
  const [view, setView] = useState("dashboard");
  const [profile, setProfile] = useState(() => persisted?.profile ?? { first: "Moshe", last: "Bell", business: "Moshe Bell Music", phone: "", email: "", dob: "" });
  const [now, setNow] = useState(new Date());
  const [dashMode, setDashMode] = useState("list");
  const [dashSort, setDashSort] = useState(() => persisted?.dashSort ?? "date-asc");
  const [bookingsSort, setBookingsSort] = useState(() => persisted?.bookingsSort ?? "date-asc");
  const [settings, setSettings] = useState(() => ({
    tz: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return "Asia/Jerusalem"; } })(),
    dateFmt: "dmy",
    goalPct: 20,
    goalType: "tzedaka",
    goalLabel: "Tzedaka",
    goalIcon: "❤️",
    ...(persisted?.settings || {}),
  }));
  APP_SETTINGS = settings; // make current settings visible to the shared date helpers
  GOAL_SETTINGS = (() => {
    const type = settings.goalType || "tzedaka";
    // Fallback label must match the type — a custom goal with no name yet should
    // read "My goal", never "Tzedaka" (which would pair tzedaka wording with
    // non-tzedaka verbs like "saved").
    const fallback = { tzedaka: "Tzedaka", vacation: "Vacation fund", savings: "Savings", custom: "My goal" }[type] || "My goal";
    return {
      pct: settings.goalPct ?? 20,
      label: settings.goalLabel || fallback,
      icon: settings.goalIcon || "❤️",
      isTzedaka: type === "tzedaka",
    };
  })();
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, []);
  const [venueModal, setVenueModal] = useState(null);
  const [events, setEvents] = useState(() => persisted?.events ?? INITIAL_EVENTS);
  const [venues, setVenues] = useState(() => persisted?.venues ?? INITIAL_VENUES);
  const [contacts, setContacts] = useState(() => persisted?.contacts ?? CONTACTS);
  const [contactCats, setContactCats] = useState(() => persisted?.contactCats ?? DEFAULT_CONTACT_CATS);
  const [newContact, setNewContact] = useState(false);
  const [openEv, setOpenEv] = useState(null);
  const [openContact, setOpenContact] = useState(null);
  const [contactFilter, setContactFilter] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [newBooking, setNewBooking] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(null);
  const [activeStat, setActiveStat] = useState(null);
  const [manualReminders, setManualReminders] = useState(() => persisted?.manualReminders ?? []);
  const [autoDone, setAutoDone] = useState(() => persisted?.autoDone ?? []);
  const [showAddR, setShowAddR] = useState(false);
  const [newRText, setNewRText] = useState("");
  const [newRDate, setNewRDate] = useState("");
  const [newRLink, setNewRLink] = useState(null); // { type: "event"|"contact"|"venue", id, label }

  // Auto-save everything whenever it changes (survives refresh once hosted)
  useEffect(() => {
    saveData({ events, venues, contacts, contactCats, manualReminders, autoDone, profile, settings, bookingsSort, dashSort });
  }, [events, venues, contacts, contactCats, manualReminders, autoDone, profile, settings, bookingsSort, dashSort]);

  const downloadBackup = () => {
    try {
      const data = { events, venues, contacts, contactCats, manualReminders, autoDone, profile, settings, _app: "SingingCRM", _exported: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `singing-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (e) { alert("Download is blocked in this preview — it will work once the app is hosted."); }
  };
  const importData = (obj) => {
    if (!obj || typeof obj !== "object") return false;
    if (obj.events) setEvents(obj.events);
    if (obj.venues) setVenues(obj.venues);
    if (obj.contacts) setContacts(obj.contacts);
    if (obj.contactCats) setContactCats(obj.contactCats);
    if (obj.manualReminders) setManualReminders(obj.manualReminders);
    if (obj.autoDone) setAutoDone(obj.autoDone);
    if (obj.profile) setProfile(obj.profile);
    if (obj.settings) setSettings(obj.settings);
    return true;
  };
  // Wipes every booking, venue, contact and reminder — used to hand the CRM off fresh.
  // Clears both the live state and the saved browser copy so old data can't reappear.
  const resetAllData = () => {
    setEvents([]); setVenues([]); setContacts([]); setManualReminders([]); setAutoDone([]);
    setOpenEv(null); setOpenContact(null); setNewBooking(null); setVenueModal(null); setAnalysis(null);
    rawRemove(STORE_KEY);
  };

  // Cancelled bookings are kept in the data but excluded from all financial totals,
  // alerts, analytics, and reminders — they only appear in the Cancelled section.
  const activeEvents = events.filter(ev => !ev.cancelled);

  const totals = activeEvents.reduce((acc, ev) => {
    acc.col += ev.fin.rcv;
    acc.my += myShareOf(ev);
    acc.crew += crewOwed(ev);
    acc.tz += Math.max(0, goalAmountOf(myShareOf(ev)) - ev.fin.tz);
    return acc;
  }, { col: 0, my: 0, crew: 0, tz: 0 });
  const pending = Math.max(0, totals.my - totals.col);

  const allAlerts = activeEvents.flatMap(ev => getAlerts(ev));
  const catAlerts = categorizeAlerts(activeEvents);
  const STAT_DEFS = [
    { key: "pending", icon: "💰", label: "Collected — pending", value: `₪${pending.toLocaleString()}`, sub: "Still to come in", subColor: pending > 0 ? "#BA7517" : "#1D9E75", accent: "#BA7517", items: catAlerts.client, title: "Clients who still owe you", empty: "No client balances outstanding." },
    { key: "crew", icon: "🎹", label: "Crew payments due", value: `₪${totals.crew.toLocaleString()}`, sub: "Outstanding", subColor: totals.crew > 0 ? "#BA7517" : "#1D9E75", accent: "#7F77DD", items: catAlerts.crew, title: "Crew you still need to pay", empty: "All crew paid up." },
    { key: "tz", icon: GOAL_SETTINGS.icon, label: `${GOAL_SETTINGS.label} still ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"}`, value: `₪${totals.tz.toLocaleString()}`, sub: `${GOAL_SETTINGS.pct}% of received`, subColor: totals.tz > 0 ? "#BA7517" : "#1D9E75", accent: "#D4537E", items: catAlerts.tz, title: `${GOAL_SETTINGS.label} still to ${GOAL_SETTINGS.isTzedaka ? "give" : "save"}`, empty: `${GOAL_SETTINGS.label} all up to date.` },
  ];
  const monthly = monthlyIncome(activeEvents).slice(-6);

  // Upsert: updates the booking in place if it already exists (e.g. from an in-progress
  // auto-save), otherwise adds it. Used for both section auto-save and final saves so a
  // booking is never duplicated or lost regardless of how the modal was closed.
  const handleAutoSave = (updated) => { setEvents(evs => evs.some(e => e.id === updated.id) ? evs.map(e => e.id === updated.id ? updated : e) : [...evs, updated]); };
  const handleSave = (updated) => { handleAutoSave(updated); setOpenEv(null); };
  const handleAddBooking = (newEv) => { handleAutoSave(newEv); setNewBooking(null); setView("events"); };
  const handleAddVenue = (v) => { setVenues(vs => vs.some(x => x.name === v.name) ? vs : [...vs, v]); };
  const handleVenueSave = (v, oldName) => {
    setVenues(vs => {
      const idx = vs.findIndex(x => (v.id && x.id === v.id) || x.name === oldName);
      if (idx === -1) return [...vs, v];
      const copy = vs.slice(); copy[idx] = v; return copy;
    });
    if (oldName && oldName !== v.name) setEvents(evs => evs.map(e => e.hall === oldName ? { ...e, hall: v.name } : e));
    setVenueModal(null);
  };
  const handleAddContact = (ct) => { setContacts(cs => [...cs, ct]); };
  const handleAddCategory = (name) => { setContactCats(cs => cs.includes(name) ? cs : [...cs, name]); };
  const handleAskAI = (ev) => { setOpenEv(null); setAiPrompt(`Prepare me for ${ev.title} and flag any outstanding finance issues`); setView("ai"); };

  const titles = { dashboard: "Dashboard", events: "Bookings", contacts: "Contacts", venues: "Venues", reminders: "Reminders", revenue: "Revenue", feedback: "Feedback", referrals: "Referrals", ai: "AI Assistant", account: "My info" };
  const isMobile = useIsMobile();

  const newBookingBlank = () => setNewBooking({
    id: "ev" + Date.now(), title: "", type: "Wedding", customType: "", date: "", dateISO: "", ym: "", year: new Date().getFullYear(),
    hall: "", kb: "", snd: "", ref: "", refSource: "Personal referral",
    songs: "", notes: "", feedback: null, tags: [],
    celeb: { last: "", first: "", note: "", phones: [{ who: "", num: "" }, { who: "", num: "" }, { who: "", num: "" }], email: "" },
    crew: [],
    fin: { tot: 0, my: 0, rcv: 0, kbf: 0, kbp: 0, sndf: 0, sndp: 0, same: false, tz: 0 },
  });

  return (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", height: isMobile ? "100dvh" : 720, overflow: "hidden", border: isMobile ? "none" : "0.5px solid var(--color-border-secondary)", borderRadius: isMobile ? 0 : 12, position: "relative", fontFamily: "var(--font-sans, sans-serif)" }}>
      {!isMobile && <Sidebar view={view} setView={setView} brand={profile.business} />}

      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--color-background-tertiary, #f5f4f1)" }}>
        <div style={{ background: isMobile ? NAVY : "var(--color-background-primary)", borderBottom: isMobile ? "none" : "0.5px solid var(--color-border-tertiary)", padding: isMobile ? "10px 14px" : "12px 20px", display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, flexShrink: 0 }}>
          <div style={{ fontSize: 15, fontWeight: isMobile ? 600 : 500, color: isMobile ? "#fff" : "var(--color-text-primary)", flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {isMobile ? `🎵 ${titles[view] || ""}` : ((view === "account" || view === "feedback") ? "" : titles[view])}
          </div>
          {!isMobile && <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", whiteSpace: "nowrap" }}>{(now, tzToday()).toLocaleDateString("en-US", { weekday: "long" })} · {fmtDate(tzToday())}</div>}
          <button onClick={() => setSearchOpen(true)}
            style={{ background: isMobile ? "rgba(255,255,255,0.15)" : "none", border: isMobile ? "none" : "0.5px solid var(--color-border-secondary)", borderRadius: 8, padding: isMobile ? "8px 11px" : "6px 12px", fontSize: isMobile ? 14 : 12, color: isMobile ? "#fff" : "var(--color-text-secondary)", cursor: "pointer" }}>🔍{isMobile ? "" : " Search"}</button>
          <button onClick={newBookingBlank}
            style={{ background: isMobile ? GOLD : NAVY, border: "none", borderRadius: 8, padding: isMobile ? "8px 12px" : "6px 12px", fontSize: isMobile ? 14 : 12, fontWeight: isMobile ? 700 : 400, color: "#fff", cursor: "pointer", whiteSpace: "nowrap" }}>{isMobile ? "＋" : "+ New Booking"}</button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? "12px 12px 16px" : "16px 20px", WebkitOverflowScrolling: "touch" }}>

          {view === "dashboard" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 12 }}>
                {STAT_DEFS.map(s => (
                  <StatTile key={s.key} icon={s.icon} label={s.label} value={s.value} sub={s.sub} subColor={s.subColor}
                    accent={s.accent} count={s.items.length} active={activeStat === s.key}
                    onClick={() => setActiveStat(a => a === s.key ? null : s.key)} />
                ))}
              </div>

              {activeStat && (() => {
                const s = STAT_DEFS.find(x => x.key === activeStat);
                return (
                  <div style={{ marginBottom: 12, background: "var(--color-background-primary)", border: `1.5px solid ${s.accent}`, borderRadius: 12, overflow: "hidden", boxShadow: `0 3px 14px ${s.accent}26` }}>
                    <div style={{ padding: "11px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", background: s.accent + "12", display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 15 }}>{s.icon}</span>
                      <span style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)", flex: 1 }}>{s.title}</span>
                      {s.items.length > 0 && <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{s.items.length} {s.items.length === 1 ? "item" : "items"}</span>}
                      <button onClick={() => setActiveStat(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-tertiary)", fontSize: 15, lineHeight: 1 }}>✕</button>
                    </div>
                    <div style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                      {s.items.length === 0
                        ? <Alert type="success">✓ {s.empty}</Alert>
                        : s.items.map((it, i) => (
                          <div key={i} onClick={() => setOpenEv(it.ev)} style={{ cursor: "pointer" }}>
                            <Alert type={s.key === "tz" ? "info" : "warning"}>
                              <span style={{ flex: 1 }}>{it.text} — <strong>{it.ev.title}</strong></span>
                              <span style={{ fontSize: 10, opacity: 0.7, whiteSpace: "nowrap" }}>Open ↗</span>
                            </Alert>
                          </div>
                        ))}
                    </div>
                  </div>
                );
              })()}

              <div style={{ marginBottom: 12 }}>
                {(() => {
                  const future = activeEvents.filter(e => { const n = daysUntil(e); return n !== null && n >= 0; });
                  const upcoming = sortEvents(future, dashSort);
                  const soonest2 = sortEvents(future, "date-asc").slice(0, 2).map(e => e.id);
                  const curYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
                  return (
                    <Panel title="Upcoming bookings" icon="📅" action={
                      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                        {dashMode === "list" && <SortSelect value={dashSort} onChange={setDashSort} />}
                        <div style={{ display: "flex", gap: 4 }}>
                          {[["list", "List"], ["calendar", "Calendar"]].map(([k, l]) => (
                            <button key={k} onClick={() => setDashMode(k)} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 20, cursor: "pointer", border: dashMode === k ? "none" : "0.5px solid var(--color-border-secondary)", background: dashMode === k ? NAVY : "transparent", color: dashMode === k ? "#fff" : "var(--color-text-secondary)" }}>{l}</button>
                          ))}
                        </div>
                        <button onClick={() => setView("events")} style={{ fontSize: 11, color: "var(--color-text-tertiary)", cursor: "pointer", border: "none", background: "none" }}>See all →</button>
                      </div>
                    }>
                      {dashMode === "calendar"
                        ? <div style={{ padding: "16px" }}><Calendar events={activeEvents} onOpen={setOpenEv} defaultMonth={curYM} /></div>
                        : upcoming.length === 0
                          ? <div style={{ padding: "18px 16px", fontSize: 13, color: "var(--color-text-tertiary)", textAlign: "center" }}>No upcoming bookings. New ones will appear here as you add them.</div>
                          : upcoming.slice(0, 6).map(ev => <EventRow key={ev.id} ev={ev} onClick={() => setOpenEv(ev)} daysInfo={<DaysPill ev={ev} emphasis={soonest2.includes(ev.id)} />} />)}
                    </Panel>
                  );
                })()}
              </div>
            </>
          )}

          {view === "events" && <BookingsView events={events} onOpen={setOpenEv} onSave={handleAutoSave} sort={bookingsSort} onSortChange={setBookingsSort} />}

          {view === "contacts" && (() => {
            const shown = contactFilter ? contacts.filter(c => c.badge === contactFilter) : contacts;
            return (
            <Panel title="Contacts" icon="👥" action={<button onClick={() => setNewContact(true)} style={{ background: NAVY, border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, color: "#fff", cursor: "pointer" }}>+ Add contact</button>}>
              {contactFilter && (
                <div style={{ padding: "8px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", gap: 8, background: "var(--color-background-secondary)" }}>
                  <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Filtered by tag:</span>
                  <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, background: catStyle(contactFilter).bg, color: catStyle(contactFilter).color }}>{contactFilter}</span>
                  <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>· {shown.length} {shown.length === 1 ? "contact" : "contacts"}</span>
                  <button onClick={() => setContactFilter(null)} style={{ marginLeft: "auto", fontSize: 11, border: "none", background: "none", color: "var(--color-text-secondary)", cursor: "pointer" }}>✕ Clear</button>
                </div>
              )}
              {shown.map(c => {
                const sub = c.info
                  ? ([c.info.phones.filter(p => p.num).map(p => p.who ? `${p.who}: ${p.num}` : p.num).join(" · "), c.info.email].filter(Boolean).join(" · ") || c.badge)
                  : c.sub;
                return (
                  <div key={c.id || c.name} onClick={() => setOpenContact(c)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", cursor: "pointer" }}
                    onMouseEnter={e => e.currentTarget.style.background = "var(--color-background-secondary)"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                    <div style={{ width: 32, height: 32, borderRadius: "50%", background: c.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 500, color: c.color, flexShrink: 0 }}>{c.initials}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, color: "var(--color-text-primary)" }}>{c.name}</div>
                      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 1 }}>{sub}</div>
                      {c.info && c.info.note && <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 1, fontStyle: "italic" }}>{c.info.note}</div>}
                    </div>
                    <span onClick={e => { e.stopPropagation(); setContactFilter(c.badge); }} title={`Show all ${c.badge}`} style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, background: c.badgeBg, color: c.badgeColor, cursor: "pointer" }}>{c.badge}</span>
                  </div>
                );
              })}
            </Panel>
            );
          })()}

          {view === "reminders" && (() => {
            const autoR = buildAutoReminders(activeEvents).map(r => ({ ...r, auto: true, done: autoDone.includes(r.id), meta: dueMeta(r.ev.date) }));
            const manR = manualReminders.map(r => ({ ...r, auto: false, ev: null, meta: dueMeta(r.dueISO) }));
            const all = [...autoR, ...manR].sort((a, b) => (Number(a.done) - Number(b.done)) || (a.meta.n - b.meta.n));
            const openCount = all.filter(r => !r.done).length;
            const overdue = all.filter(r => !r.done && r.meta.n < 0).length;
            const toggle = (r) => {
              if (r.auto) setAutoDone(s => s.includes(r.id) ? s.filter(x => x !== r.id) : [...s, r.id]);
              else setManualReminders(rs => rs.map(x => x.id === r.id ? { ...x, done: !x.done } : x));
            };
            const addManual = () => {
              if (!newRText.trim()) return;
              const sub = newRLink
                ? `Linked to ${newRLink.type}: ${newRLink.label}`
                : "Personal reminder";
              setManualReminders(rs => [...rs, { id: "m" + Date.now(), text: newRText.trim(), sub, dueISO: newRDate, done: false, link: newRLink || null }]);
              setNewRText(""); setNewRDate(""); setNewRLink(null); setShowAddR(false);
            };

            // build searchable lists for the link picker
            const linkOptions = [
              ...events.map(e => ({ type: "event", id: e.id, label: e.title, meta: fmtDate(e.date) })),
              ...contacts.map(c => ({ type: "contact", id: c.name, label: c.name, meta: c.badge || "" })),
              ...venues.map(v => ({ type: "venue", id: v.id || v.name, label: v.name, meta: v.address || "" })),
            ];
            const linkIcon = { event: "📅", contact: "👤", venue: "📍" };

            // resolve the linked object for display/navigation on existing reminders
            const resolveLink = (link) => {
              if (!link) return null;
              if (link.type === "event") return { obj: events.find(e => e.id === link.id), nav: (obj) => setOpenEv(obj) };
              if (link.type === "contact") return { obj: contacts.find(c => c.name === link.id), nav: (obj) => setOpenContact(obj) };
              if (link.type === "venue") return { obj: venues.find(v => (v.id || v.name) === link.id), nav: () => {} };
              return null;
            };

            return (
            <Panel title="Reminders & tasks" icon="🔔"
              action={<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{openCount} open{overdue > 0 ? <span style={{ color: "#A32D2D" }}> · {overdue} overdue</span> : ""}</span>
                <button onClick={() => setShowAddR(v => !v)} style={{ background: NAVY, border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, color: "#fff", cursor: "pointer" }}>+ Add reminder</button>
              </div>}>

              {showAddR && (
                <div style={{ padding: "14px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-secondary)", display: "flex", flexDirection: "column", gap: 10 }}>
                  <input value={newRText} autoFocus placeholder="What do you need to remember?" onChange={e => setNewRText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addManual(); }}
                    style={{ ...inputStyle }} />
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input type="date" value={newRDate} onChange={e => setNewRDate(e.target.value)} style={{ ...inputStyle, width: 150, flexShrink: 0 }} />
                    {/* Link picker */}
                    <div style={{ flex: 1, minWidth: 160, position: "relative" }}>
                      {newRLink
                        ? <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderRadius: 8, background: "#EEEDFE", border: "0.5px solid #c5c2f5", fontSize: 12 }}>
                            <span>{linkIcon[newRLink.type]}</span>
                            <span style={{ flex: 1, color: "#3C3489", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{newRLink.label}</span>
                            <button onClick={() => setNewRLink(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#3C3489", fontSize: 13, padding: 0, lineHeight: 1 }}>✕</button>
                          </div>
                        : <select onChange={e => {
                              const val = e.target.value;
                              if (!val) { setNewRLink(null); return; }
                              const opt = linkOptions.find(o => `${o.type}::${o.id}` === val);
                              if (opt) setNewRLink({ type: opt.type, id: opt.id, label: opt.label });
                              e.target.value = "";
                            }}
                            style={{ ...inputStyle, color: "var(--color-text-tertiary)" }}>
                            <option value="">🔗 Link to event, contact or venue (optional)</option>
                            {["event", "contact", "venue"].map(type => {
                              const group = linkOptions.filter(o => o.type === type);
                              if (!group.length) return null;
                              return <optgroup key={type} label={type === "event" ? "📅 Events" : type === "contact" ? "👤 Contacts" : "📍 Venues"}>
                                {group.map(o => <option key={`${o.type}::${o.id}`} value={`${o.type}::${o.id}`}>{o.label}{o.meta ? ` — ${o.meta}` : ""}</option>)}
                              </optgroup>;
                            })}
                          </select>
                      }
                    </div>
                    <button onClick={addManual} disabled={!newRText.trim()} style={{ padding: "8px 14px", borderRadius: 8, fontSize: 12, border: "none", background: newRText.trim() ? GOLD : "#d8d6cf", color: "#fff", cursor: newRText.trim() ? "pointer" : "not-allowed", flexShrink: 0 }}>Save</button>
                    <button onClick={() => { setShowAddR(false); setNewRText(""); setNewRDate(""); setNewRLink(null); }} style={{ padding: "8px 12px", borderRadius: 8, fontSize: 12, border: "0.5px solid var(--color-border-secondary)", background: "none", color: "var(--color-text-secondary)", cursor: "pointer", flexShrink: 0 }}>Cancel</button>
                  </div>
                </div>
              )}

              {all.length === 0 && <div style={{ padding: "20px 16px", fontSize: 13, color: "var(--color-text-tertiary)", textAlign: "center" }}>Nothing outstanding — you're all caught up. 🎉</div>}
              {all.map(r => {
                const linked = r.link ? resolveLink(r.link) : null;
                return (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  <div onClick={() => toggle(r)} title={r.done ? "Mark as not done" : "Mark as done"}
                    style={{ width: 18, height: 18, border: r.done ? "none" : "1.5px solid var(--color-border-secondary)", borderRadius: 5, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: r.done ? "#1D9E75" : "transparent", cursor: "pointer" }}>
                    {r.done && <span style={{ color: "#fff", fontSize: 11 }}>✓</span>}
                  </div>
                  <div onClick={() => r.ev && setOpenEv(r.ev)} style={{ flex: 1, minWidth: 0, cursor: r.ev ? "pointer" : "default" }}>
                    <div style={{ fontSize: 13, color: "var(--color-text-primary)", textDecoration: r.done ? "line-through" : "none", opacity: r.done ? 0.55 : 1 }}>{r.icon ? r.icon + " " : ""}{r.text}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>{r.auto ? r.sub : ((r.link && linked && linked.obj) ? "" : r.sub)}{r.ev ? " · open booking →" : ""}</span>
                      {r.link && linked && linked.obj && (
                        <span onClick={e => { e.stopPropagation(); linked.nav(linked.obj); }}
                          style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, background: "#EEEDFE", color: "#3C3489", border: "0.5px solid #c5c2f5", cursor: linked.type !== "venue" ? "pointer" : "default", display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 500 }}>
                          {linkIcon[r.link.type]} {r.link.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 500, color: r.done ? "var(--color-text-tertiary)" : r.meta.color, whiteSpace: "nowrap" }}>{r.meta.label}</div>
                  {!r.auto && <button onClick={() => setManualReminders(rs => rs.filter(x => x.id !== r.id))} title="Delete" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-tertiary)", fontSize: 14, flexShrink: 0 }}>✕</button>}
                </div>
              );
              })}
              <div style={{ padding: "10px 16px", fontSize: 10, color: "var(--color-text-tertiary)", fontStyle: "italic" }}>Money, {GOAL_SETTINGS.label.toLowerCase()} and upcoming-event reminders are generated automatically from your bookings and disappear once the booking is settled.</div>
            </Panel>
            );
          })()}

          {view === "revenue" && (
            <>
              <Panel title="My income overview" icon="💰">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, padding: 14 }}>
                  {[["My share collected", `₪${totals.col.toLocaleString()}`, "Net of crew costs", "#1D9E75"],
                    ["Still owed to me", `₪${pending.toLocaleString()}`, "From clients", "#BA7517"],
                    [`${GOAL_SETTINGS.label} ${GOAL_SETTINGS.isTzedaka ? "given" : "saved"}`, `₪${activeEvents.reduce((s, e) => s + e.fin.tz, 0).toLocaleString()}`, totals.tz > 0 ? `₪${totals.tz.toLocaleString()} still ${GOAL_SETTINGS.isTzedaka ? "owed" : "to set aside"}` : "All up to date ✓", totals.tz > 0 ? "#BA7517" : "#1D9E75"]
                  ].map(([l, v, s, sc]) => (
                    <div key={l} style={{ background: "var(--color-background-secondary)", borderRadius: 8, padding: "12px 14px" }}>
                      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginBottom: 4 }}>{l}</div>
                      <div style={{ fontSize: 18, fontWeight: 500, color: "var(--color-text-primary)" }}>{v}</div>
                      <div style={{ fontSize: 11, color: sc, marginTop: 2 }}>{s}</div>
                    </div>
                  ))}
                </div>
              </Panel>
              <div style={{ marginTop: 12 }}>
                <Analytics events={activeEvents} />
              </div>
              <div style={{ marginTop: 12 }}>
                <Panel title="Per-event breakdown" icon="📊" action={<span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>Tip: click a column header to analyze it</span>}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, tableLayout: "fixed" }}>
                    <thead><tr>{[["Event", "event"], ["Total fee", "tot"], ["My share", "my"], ["Collected", "rcv"], ["Crew paid", "crew"], [GOAL_SETTINGS.label, "tz"], ["Status", null]].map(([h, key]) => (
                      <th key={h} onClick={() => key && setAnalysis(key)}
                        style={{ textAlign: "left", padding: "8px 12px", color: key ? "var(--color-text-secondary)" : "var(--color-text-tertiary)", fontWeight: 500, borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 11, cursor: key ? "pointer" : "default", userSelect: "none" }}
                        onMouseEnter={e => { if (key) e.currentTarget.style.color = "var(--color-text-primary)"; }}
                        onMouseLeave={e => { if (key) e.currentTarget.style.color = "var(--color-text-secondary)"; }}>
                        {h}{key && <span style={{ fontSize: 9, opacity: 0.6 }}> 📊</span>}
                      </th>
                    ))}</tr></thead>
                    <tbody>
                      {activeEvents.map(ev => {
                        const f = ev.fin;
                        const my = myShareOf(ev);
                        const cs = !my ? "na" : f.rcv >= my ? "paid" : f.rcv > 0 ? "partial" : "unpaid";
                        const crewO = crewOwed(ev);
                        const crewT = crewFeesTotal(ev);
                        const crs = crewT === 0 ? "na" : crewO === 0 ? "paid" : crewO < crewT ? "partial" : "unpaid";
                        const tzt = goalAmountOf(my);
                        const tzs = tzt === 0 ? "na" : f.tz >= tzt ? "paid" : f.tz > 0 ? "partial" : "unpaid";
                        const al = getAlerts(ev).length;
                        return (
                          <tr key={ev.id} onClick={() => setOpenEv(ev)} style={{ cursor: "pointer" }}>
                            <td style={{ padding: "8px 12px", fontWeight: 500, color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>{ev.title.split("—")[0].trim()}</td>
                            <td style={{ padding: "8px 12px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>₪{f.tot.toLocaleString()}</td>
                            <td style={{ padding: "8px 12px", color: "var(--color-text-primary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>₪{my.toLocaleString()}</td>
                            <td style={{ padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}><span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, ...pill(cs) }}>{cs === "paid" ? "Paid" : cs === "partial" ? `₪${f.rcv.toLocaleString()}/${my.toLocaleString()}` : cs === "unpaid" ? "Unpaid" : "N/A"}</span></td>
                            <td style={{ padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}><span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, ...pill(crs) }}>{crs === "paid" ? "Paid" : crs === "na" ? "N/A" : `₪${crewO.toLocaleString()} due`}</span></td>
                            <td style={{ padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}><span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 20, fontWeight: 500, ...pill(tzs) }}>{tzs === "paid" ? "Done" : tzs === "na" ? "N/A" : `₪${Math.max(0, tzt - f.tz).toLocaleString()} left`}</span></td>
                            <td style={{ padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", color: al > 0 ? "#BA7517" : "#1D9E75" }}>{al > 0 ? `${al} ⚠` : "✓"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Panel>
              </div>
            </>
          )}

          {view === "feedback" && (() => {
            const reviews = activeEvents.filter(e => e.feedback).map(e => ({ ev: e, stars: ratingOf(e) }));
            const rated = reviews.filter(r => r.stars != null);
            const avg = rated.length ? rated.reduce((s, r) => s + r.stars, 0) / rated.length : 0;
            return (
            <>
              <PageHeading icon="⭐" title="Feedback & reviews" />
              <div style={{ background: NAVY, color: "#fff", borderRadius: 12, padding: "16px 20px", display: "flex", alignItems: "center", gap: 18, marginBottom: 12 }}>
                <div style={{ fontSize: 36, fontWeight: 600, lineHeight: 1 }}>{avg ? avg.toFixed(1) : "—"}</div>
                <div>
                  <Stars value={avg} size={20} />
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 3 }}>average rating from {rated.length} review{rated.length === 1 ? "" : "s"}</div>
                </div>
                <div style={{ marginLeft: "auto", textAlign: "right" }}>
                  <div style={{ fontSize: 22, fontWeight: 600 }}>{reviews.length}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }}>events with feedback</div>
                </div>
              </div>
              <Panel title="Feedback & reviews" icon="⭐" hideHeader>
                {reviews.length === 0 && <div style={{ padding: "20px 16px", fontSize: 13, color: "var(--color-text-tertiary)", textAlign: "center" }}>No feedback yet. Add it on a booking's Songs & notes tab and it will show up here.</div>}
                {reviews.map(({ ev, stars }) => (
                  <div key={ev.id} style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, gap: 8 }}>
                      <span onClick={() => setOpenEv(ev)} title="Open this booking"
                        style={{ fontSize: 13, fontWeight: 500, color: NAVY, cursor: "pointer", textDecoration: "underline", textDecorationColor: "rgba(30,43,74,0.35)" }}>{ev.title} ↗</span>
                      <span style={{ fontSize: 11, color: "var(--color-text-tertiary)", whiteSpace: "nowrap" }}>{fmtDate(ev.date)}</span>
                    </div>
                    <div style={{ marginBottom: 4 }}><Stars value={stars} /></div>
                    <div style={{ fontSize: 12, color: "var(--color-text-secondary)", lineHeight: 1.5 }}>{ev.feedback}</div>
                    {ev.tags && ev.tags.length > 0 && (
                      <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>{ev.tags.map(t => <Tag key={t} name={t} />)}</div>
                    )}
                  </div>
                ))}
              </Panel>
            </>
            );
          })()}

          {view === "account" && <SettingsView profile={profile} setProfile={setProfile} settings={settings} setSettings={setSettings} onExport={downloadBackup} onImport={importData} onReset={resetAllData} storageOk={storageOk} />}
          {view === "venues" && <Venues venues={venues} events={events} onOpenVenue={(v) => setVenueModal({ venue: v, isNew: false })} onNewVenue={() => setVenueModal({ venue: {}, isNew: true })} />}
          {view === "referrals" && <Referrals events={activeEvents} onOpen={setOpenEv} />}

          {view === "ai" && (
            <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "12px 16px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 13, fontWeight: 500, color: "var(--color-text-primary)", display: "flex", alignItems: "center", gap: 8 }}><span style={{ color: GOLD }}>✨</span> AI Assistant — full CRM context</div>
              <AIChat chatId="full" initialMsg={aiPrompt || `Shalom${profile.first ? " " + profile.first : ""}! I know all your bookings, finances, crew payments, ${GOAL_SETTINGS.label.toLowerCase()}, and referral sources. Ask me anything.`} events={events} contacts={contacts} venues={venues} profile={profile} />
            </div>
          )}

        </div>
      </div>

      {isMobile && <MobileNav view={view} setView={setView} />}

      {openEv && <EventModal ev={openEv} onClose={() => setOpenEv(null)} onSave={handleSave} onAutoSave={handleAutoSave} onAskAI={handleAskAI} venues={venues} onAddVenue={handleAddVenue} onAddContact={handleAddContact} categories={contactCats} onAddCategory={handleAddCategory} contacts={contacts} onOpenContact={setOpenContact} />}
      {newBooking && <EventModal ev={newBooking} isNew onClose={() => setNewBooking(null)} onSave={handleAddBooking} onAutoSave={handleAutoSave} onAskAI={() => {}} venues={venues} onAddVenue={handleAddVenue} onAddContact={handleAddContact} categories={contactCats} onAddCategory={handleAddCategory} contacts={contacts} onOpenContact={setOpenContact} />}
      {newContact && <ContactFormModal initial={{ category: contactCats[0] }} chooseCategory categories={contactCats} onAddCategory={handleAddCategory} onClose={() => setNewContact(false)} onSave={(info) => { handleAddContact(infoToContact(info)); setNewContact(false); setView("contacts"); }} />}
      {openContact && <ContactModal contact={openContact} events={events} onClose={() => setOpenContact(null)} onOpenEvent={(e) => { setOpenContact(null); setOpenEv(e); }} onFilterTag={(tag) => { setOpenContact(null); setContactFilter(tag); setView("contacts"); }} />}
      {venueModal && <VenueModal venue={venueModal.venue} isNew={venueModal.isNew} onClose={() => setVenueModal(null)} onSave={handleVenueSave} />}
      {analysis && <AnalysisModal metricKey={analysis} events={activeEvents} onClose={() => setAnalysis(null)} onOpenEvent={(e) => { setAnalysis(null); setOpenEv(e); }} />}
      {searchOpen && <SearchOverlay events={events} venues={venues} contacts={contacts}
        onOpenEvent={(e) => { setSearchOpen(false); setOpenEv(e); }}
        onGoView={(v) => { setSearchOpen(false); setView(v); }}
        onClose={() => setSearchOpen(false)} />}
    </div>
  );
}
