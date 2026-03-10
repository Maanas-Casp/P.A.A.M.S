import React, { useState, useEffect, useRef } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import {
  AlertTriangle, CheckCircle, Activity, ShieldAlert,
  List, LayoutDashboard, Wifi, WifiOff, TrendingUp,
  DollarSign, Building2, Clock
} from 'lucide-react';

const API_BASE = "http://localhost:8001";
const WS_URL = "ws://localhost:8001/ws";

// ─── Suggestion map ────────────────────────────────────────────────────────────
const SUGGESTIONS = {
  "High Value Transaction": "🔐 Require 2FA or call the customer to verify this large transaction before processing.",
  "Rapid Fire Transactions": "🚫 Temporarily freeze the card and send an OTP to the user for confirmation.",
  "Distant Location": "📍 Ask the user to confirm their travel status; if unconfirmed, decline and flag.",
  "International Transaction": "🌐 Flag for manual review — check if the user has prior international transaction history.",
  "Velocity Abuse": "⏱️ Rate-limit the user's account and trigger a security alert for account takeover.",
  "General Suspicion": "🔍 Queue for Level-1 analyst manual review within 24 hours.",
};

function getSeverityStyle(severity) {
  if (severity === "high") return { bg: "#FEF2F2", border: "#FECACA", badge: "#DC2626", badgeBg: "#FEE2E2", label: "HIGH" };
  if (severity === "medium") return { bg: "#FFFBEB", border: "#FDE68A", badge: "#D97706", badgeBg: "#FEF3C7", label: "MEDIUM" };
  return { bg: "#F0FDF4", border: "#BBF7D0", badge: "#16A34A", badgeBg: "#DCFCE7", label: "LOW" };
}

function formatCurrency(amount, currency = "INR") {
  if (amount == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: currency || "INR", maximumFractionDigits: 0,
  }).format(amount);
}

// ─── MetricCard ────────────────────────────────────────────────────────────────
const MetricCard = ({ title, value, icon: Icon, color, subtitle }) => (
  <div style={{
    background: "white", padding: "1.25rem 1.5rem", borderRadius: "12px",
    boxShadow: "0 1px 6px rgba(0,0,0,0.08)", border: "1px solid #F3F4F6",
    display: "flex", alignItems: "center", gap: "1rem",
    transition: "transform 0.15s", cursor: "default",
  }}
    onMouseEnter={e => e.currentTarget.style.transform = "translateY(-2px)"}
    onMouseLeave={e => e.currentTarget.style.transform = "translateY(0)"}
  >
    <div style={{ padding: "0.75rem", borderRadius: "50%", background: color + "22" }}>
      <Icon style={{ width: 28, height: 28, color }} />
    </div>
    <div>
      <p style={{ color: "#6B7280", fontSize: "0.8rem", fontWeight: 500, marginBottom: 2 }}>{title}</p>
      <p style={{ color: "#111827", fontSize: "1.6rem", fontWeight: 700, lineHeight: 1 }}>{value}</p>
      {subtitle && <p style={{ color: "#9CA3AF", fontSize: "0.7rem", marginTop: 2 }}>{subtitle}</p>}
    </div>
  </div>
);

// ─── AlertCard ─────────────────────────────────────────────────────────────────
const AlertCard = ({ alert }) => {
  const s = getSeverityStyle(alert.severity);
  const tip = alert.risk_factors
    ?.map(f => SUGGESTIONS[f] || SUGGESTIONS["General Suspicion"])
    .join(" ") || SUGGESTIONS["General Suspicion"];

  return (
    <div style={{
      background: s.bg, border: `1px solid ${s.border}`,
      borderRadius: "10px", padding: "0.9rem 1rem", marginBottom: "0.6rem",
      transition: "box-shadow 0.15s",
    }}
      onMouseEnter={e => e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)"}
      onMouseLeave={e => e.currentTarget.style.boxShadow = "none"}
    >
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.45rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
          <Building2 style={{ width: 15, height: 15, color: "#374151" }} />
          <span style={{ fontWeight: 700, color: "#111827", fontSize: "0.9rem" }}>
            {alert.merchant || "Unknown Merchant"}
          </span>
        </div>
        <span style={{
          background: s.badgeBg, color: s.badge, border: `1px solid ${s.border}`,
          fontSize: "0.65rem", fontWeight: 700, padding: "2px 7px", borderRadius: 20,
          letterSpacing: "0.05em"
        }}>{s.label}</span>
      </div>

      {/* Amount + time */}
      <div style={{ display: "flex", gap: "1rem", marginBottom: "0.45rem" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#374151", fontSize: "0.82rem" }}>
          <DollarSign style={{ width: 13, height: 13 }} />
          {formatCurrency(alert.amount, alert.currency)}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#6B7280", fontSize: "0.78rem" }}>
          <Clock style={{ width: 12, height: 12 }} />
          {alert.time || new Date(alert.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>

      {/* Risk tags */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.3rem", marginBottom: "0.55rem" }}>
        {(alert.risk_factors || ["General Suspicion"]).map((f, i) => (
          <span key={i} style={{
            background: "#FEE2E2", color: "#991B1B", fontSize: "0.68rem",
            padding: "2px 8px", borderRadius: 20, fontWeight: 600
          }}>{f}</span>
        ))}
      </div>

      {/* Suggestion */}
      <div style={{
        background: "white", borderRadius: "7px", padding: "0.5rem 0.7rem",
        borderLeft: `3px solid ${s.badge}`, fontSize: "0.78rem", color: "#374151", lineHeight: 1.5
      }}>
        <strong>⚡ Action: </strong>{tip}
      </div>
    </div>
  );
};

// ─── App ───────────────────────────────────────────────────────────────────────
function App() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [data, setData] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState({
    total_transactions: "—", safe_transactions: "—",
    fraud_alerts: "—", system_load: "Connecting…"
  });
  const [modelMetrics, setModelMetrics] = useState(null);
  const [wsStatus, setWsStatus] = useState("connecting"); // connecting | live | offline
  const wsRef = useRef(null);

  // ── WebSocket (live push) ──────────────────────────────────────────────────
  const connectWS = () => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setWsStatus("live");
    ws.onclose = () => {
      setWsStatus("offline");
      setTimeout(connectWS, 4000);  // auto-reconnect
    };
    ws.onerror = () => ws.close();

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === "stats") {
        setStats(prev => ({
          ...prev,
          total_transactions: msg.total_transactions,
          safe_transactions: msg.safe_transactions,
          fraud_alerts: msg.fraud_alerts,
        }));
      }
      if (msg.type === "new_alert") {
        const a = msg.alert;
        setAlerts(prev => {
          if (prev.find(x => x.transaction_id === a.transaction_id)) return prev;
          const formatted = {
            ...a,
            id: a.transaction_id,
            severity: a.fraud_probability > 0.8 ? "high" : a.fraud_probability > 0.6 ? "medium" : "low",
            time: new Date(a.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          };
          return [formatted, ...prev].slice(0, 100);
        });
      }
    };
  };

  // ── HTTP polling (metrics chart + initial load) ─────────────────────────────
  const fetchMetrics = async () => {
    try {
      const [metricsRes, alertsRes, loadRes] = await Promise.all([
        fetch(`${API_BASE}/metrics`),
        fetch(`${API_BASE}/alerts`),
        fetch(`${API_BASE}/stats`),
      ]);
      if (metricsRes.ok) {
        const d = await metricsRes.json();
        if (Array.isArray(d) && d.some(r => r.normal > 0 || r.fraud > 0)) setData(d);
      }
      if (alertsRes.ok) {
        const raw = await alertsRes.json();
        setAlerts(raw.map(a => ({
          ...a,
          id: a.transaction_id,
          severity: a.fraud_probability > 0.8 ? "high" : a.fraud_probability > 0.6 ? "medium" : "low",
          time: new Date(a.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        })));
      }
      if (loadRes.ok) {
        const s = await loadRes.json();
        setStats(s);
      }
    } catch (_) { }
  };

  const fetchModelMetrics = async () => {
    try {
      const res = await fetch(`${API_BASE}/model-metrics`);
      if (res.ok) setModelMetrics(await res.json());
    } catch (_) { }
  };

  useEffect(() => {
    connectWS();
    fetchMetrics();
    fetchModelMetrics();
    const interval = setInterval(fetchMetrics, 5000);
    return () => {
      clearInterval(interval);
      wsRef.current?.close();
    };
  }, []);

  const wsIndicator = wsStatus === "live"
    ? <span style={{ display: "flex", alignItems: "center", gap: 5, background: "#D1FAE5", color: "#065F46", fontSize: "0.75rem", fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid #6EE7B7" }}>
      <Wifi style={{ width: 12, height: 12 }} /> Live
    </span>
    : <span style={{ display: "flex", alignItems: "center", gap: 5, background: "#FEF3C7", color: "#92400E", fontSize: "0.75rem", fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid #FDE68A" }}>
      <WifiOff style={{ width: 12, height: 12 }} /> Reconnecting…
    </span>;

  return (
    <div style={{ minHeight: "100vh", background: "#F9FAFB", padding: "2rem" }}>
      <div style={{ maxWidth: 1280, margin: "0 auto" }}>

        {/* ── Header ── */}
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem" }}>
          <div>
            <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#111827", letterSpacing: "-0.02em" }}>
              P.A.A.M.S — Fraud Detection System
            </h1>
            <p style={{ color: "#6B7280", marginTop: 4, fontSize: "0.85rem" }}>
              Real-time Predictive Analytics for Anomaly & Malicious Surveillance
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {wsIndicator}
            <span style={{ background: "#DBEAFE", color: "#1D4ED8", fontSize: "0.75rem", fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid #BFDBFE" }}>
              System Online
            </span>
          </div>
        </header>

        {/* ── Tabs ── */}
        <div style={{ display: "flex", gap: "0.75rem", marginBottom: "2rem" }}>
          {[
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "fraud_data", label: "Fraud Data & Actions", icon: List },
            { id: "model", label: "Model Performance", icon: TrendingUp },
          ].map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)} style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "0.5rem 1.1rem", borderRadius: 8, fontWeight: 600,
              fontSize: "0.85rem", border: "none", cursor: "pointer",
              background: activeTab === id ? "#2563EB" : "white",
              color: activeTab === id ? "white" : "#374151",
              boxShadow: activeTab === id ? "0 2px 8px rgba(37,99,235,0.3)" : "0 1px 3px rgba(0,0,0,0.08)",
              transition: "all 0.15s",
            }}>
              <Icon style={{ width: 16, height: 16 }} />
              {label}
            </button>
          ))}
        </div>

        {/* ════ Dashboard Tab ════ */}
        {activeTab === "dashboard" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px,1fr))", gap: "1.25rem", marginBottom: "2rem" }}>
              <MetricCard title="Total Transactions" value={stats.total_transactions} icon={Activity} color="#3B82F6" subtitle="All-time" />
              <MetricCard title="Safe Transactions" value={stats.safe_transactions} icon={CheckCircle} color="#10B981" subtitle="No fraud detected" />
              <MetricCard title="Fraud Alerts" value={stats.fraud_alerts} icon={ShieldAlert} color="#EF4444" subtitle="Flagged for review" />
              <MetricCard title="System Load" value={stats.system_load} icon={Activity} color="#F59E0B" />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "1.5rem" }}>
              {/* Chart */}
              <div style={{ background: "white", padding: "1.5rem", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,0.08)", border: "1px solid #F3F4F6" }}>
                <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#111827", marginBottom: "1rem" }}>
                  Transaction Volume — Hourly
                </h2>
                <div style={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                      <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 11 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 11 }} />
                      <Tooltip contentStyle={{ borderRadius: 8, border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
                      <Legend iconType="circle" />
                      <Line type="monotone" dataKey="normal" stroke="#10B981" strokeWidth={2.5} dot={false} name="Safe" />
                      <Line type="monotone" dataKey="fraud" stroke="#EF4444" strokeWidth={2.5} dot={false} name="Fraud" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Recent Alerts panel */}
              <div style={{ background: "white", padding: "1.25rem", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,0.08)", border: "1px solid #F3F4F6", overflowY: "auto", maxHeight: 380 }}>
                <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#111827", marginBottom: "0.9rem" }}>
                  Recent Alerts
                </h2>
                {alerts.length === 0
                  ? <p style={{ color: "#9CA3AF", fontSize: "0.85rem", textAlign: "center", paddingTop: "2rem" }}>
                    ⏳ Waiting for transactions…
                  </p>
                  : alerts.slice(0, 6).map((a, i) => <AlertCard key={i} alert={a} />)
                }
                <div style={{ textAlign: "center", paddingTop: "0.5rem" }}>
                  <button onClick={() => setActiveTab("fraud_data")} style={{
                    background: "none", border: "none", color: "#2563EB",
                    fontSize: "0.8rem", fontWeight: 600, cursor: "pointer"
                  }}>View all details →</button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ════ Fraud Data Tab ════ */}
        {activeTab === "fraud_data" && (
          <div style={{ background: "white", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,0.08)", border: "1px solid #F3F4F6", overflow: "hidden" }}>
            <div style={{ padding: "1.25rem 1.5rem", borderBottom: "1px solid #F3F4F6" }}>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#111827" }}>
                All Fraud Alerts — Detailed View
              </h2>
              <p style={{ color: "#6B7280", fontSize: "0.82rem", marginTop: 3 }}>
                {alerts.length} alert{alerts.length !== 1 ? "s" : ""} detected. Each includes merchant, amount, risk factors, and recommended action.
              </p>
            </div>

            {alerts.length === 0
              ? <div style={{ padding: "3rem", textAlign: "center", color: "#9CA3AF" }}>
                ⏳ No fraud alerts yet — data is flowing, give it a moment.
              </div>
              : <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.83rem" }}>
                  <thead>
                    <tr style={{ background: "#F9FAFB", borderBottom: "2px solid #E5E7EB" }}>
                      {["Severity", "Merchant", "Amount", "Risk Factors", "Time", "Recommended Action"].map(h => (
                        <th key={h} style={{ padding: "0.75rem 1rem", textAlign: "left", fontWeight: 700, color: "#374151", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.04em" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((alert, i) => {
                      const s = getSeverityStyle(alert.severity);
                      const tip = (alert.risk_factors || ["General Suspicion"])
                        .map(f => SUGGESTIONS[f] || SUGGESTIONS["General Suspicion"])
                        .join(" ");
                      return (
                        <tr key={i} style={{ borderBottom: "1px solid #F3F4F6", transition: "background 0.1s" }}
                          onMouseEnter={e => e.currentTarget.style.background = "#F9FAFB"}
                          onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                        >
                          <td style={{ padding: "0.75rem 1rem" }}>
                            <span style={{ background: s.badgeBg, color: s.badge, border: `1px solid ${s.border}`, fontSize: "0.68rem", fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>{s.label}</span>
                          </td>
                          <td style={{ padding: "0.75rem 1rem", fontWeight: 700, color: "#111827" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                              <Building2 style={{ width: 13, height: 13, color: "#6B7280" }} />
                              {alert.merchant || "—"}
                            </div>
                          </td>
                          <td style={{ padding: "0.75rem 1rem", fontWeight: 600, color: "#DC2626" }}>
                            {formatCurrency(alert.amount, alert.currency)}
                          </td>
                          <td style={{ padding: "0.75rem 1rem" }}>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                              {(alert.risk_factors || ["General Suspicion"]).map((f, j) => (
                                <span key={j} style={{ background: "#FEE2E2", color: "#991B1B", fontSize: "0.65rem", padding: "2px 7px", borderRadius: 20, fontWeight: 600 }}>{f}</span>
                              ))}
                            </div>
                          </td>
                          <td style={{ padding: "0.75rem 1rem", color: "#6B7280", whiteSpace: "nowrap" }}>
                            {alert.time || "—"}
                          </td>
                          <td style={{ padding: "0.75rem 1rem", color: "#374151", maxWidth: 320 }}>
                            <div style={{ background: "#F0FDF4", borderLeft: "3px solid #16A34A", padding: "0.4rem 0.6rem", borderRadius: 6, fontSize: "0.78rem", lineHeight: 1.5 }}>
                              {tip}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            }
          </div>
        )}

        {/* ════ Model Performance Tab ════ */}
        {activeTab === "model" && (
          <div style={{ display: "grid", gap: "1.25rem" }}>
            <div style={{ background: "white", borderRadius: 12, padding: "1.5rem", boxShadow: "0 1px 6px rgba(0,0,0,0.08)" }}>
              <h2 style={{ fontWeight: 700, color: "#111827", marginBottom: "1rem" }}>ML Model Performance</h2>
              {!modelMetrics
                ? <p style={{ color: "#9CA3AF" }}>Loading metrics…</p>
                : Object.entries(modelMetrics).map(([name, m]) => (
                  <div key={name} style={{ marginBottom: "1.5rem", paddingBottom: "1.5rem", borderBottom: "1px solid #F3F4F6" }}>
                    <h3 style={{ fontWeight: 700, color: "#1D4ED8", marginBottom: "0.75rem" }}>{name}</h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px,1fr))", gap: "0.75rem" }}>
                      {[
                        ["Accuracy", ((m.accuracy || 0) * 100).toFixed(1) + "%"],
                        ["Precision", ((m.report?.["1"]?.precision || 0) * 100).toFixed(1) + "%"],
                        ["Recall", ((m.report?.["1"]?.recall || 0) * 100).toFixed(1) + "%"],
                        ["F1 Score", ((m.report?.["1"]?.["f1-score"] || 0) * 100).toFixed(1) + "%"],
                      ].map(([label, val]) => (
                        <div key={label} style={{ background: "#EFF6FF", borderRadius: 8, padding: "0.75rem 1rem", textAlign: "center" }}>
                          <p style={{ color: "#1D4ED8", fontSize: "1.3rem", fontWeight: 800 }}>{val}</p>
                          <p style={{ color: "#3B82F6", fontSize: "0.72rem", fontWeight: 600, textTransform: "uppercase" }}>{label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              }
            </div>
          </div>
        )}

      </div>

      {/* ── Footer ── */}
      <footer style={{ marginTop: "3rem", borderTop: "1px solid #E5E7EB", paddingTop: "1.5rem", paddingBottom: "1rem", textAlign: "center" }}>
        <p style={{ fontWeight: 700, fontSize: "1rem", color: "#1F2937", letterSpacing: "0.05em", marginBottom: 4 }}>P.A.A.M.S</p>
        <p style={{ color: "#4B5563", fontSize: "0.85rem", marginBottom: 4 }}>
          &copy; Predictive Analytics for Anomaly &amp; Malicious Surveillance
        </p>
        <p style={{ color: "#9CA3AF", fontSize: "0.73rem" }}>
          Team: Prabal &bull; Arhaan &bull; Anmol &bull; Maanas &bull; Swastik
        </p>
      </footer>
    </div>
  );
}

export default App;
