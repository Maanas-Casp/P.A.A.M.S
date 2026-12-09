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

function FraudRateTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div style={{ background: "white", border: "1px solid #E5E7EB", borderRadius: 8, padding: "0.7rem 0.9rem", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
      <p style={{ color: "#64748B", fontSize: "0.75rem", marginBottom: 4 }}>{label} hour-of-day</p>
      <p style={{ color: "#DC2626", fontSize: "0.95rem", fontWeight: 700 }}>{row.fraud_rate_pct.toFixed(1)}% fraud alert rate</p>
      <p style={{ color: "#475569", fontSize: "0.75rem", marginTop: 3 }}>{row.fraud.toLocaleString()} alerts / {row.total.toLocaleString()} transactions</p>
    </div>
  );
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

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "0.55rem", fontSize: "0.7rem" }}>
        <span style={{ background: "#EFF6FF", color: "#1D4ED8", padding: "3px 7px", borderRadius: 6 }}>
          Classical {alert.classical_fraud_probability == null ? "—" : `${(alert.classical_fraud_probability * 100).toFixed(1)}%`}
        </span>
        <span style={{ background: "#F3E8FF", color: "#7E22CE", padding: "3px 7px", borderRadius: 6 }}>
          Quantum {alert.quantum_fraud_probability == null ? "—" : `${(alert.quantum_fraud_probability * 100).toFixed(1)}%`}
        </span>
        {alert.fraud_probability != null && <span style={{ color: "#475569", padding: "3px 2px" }}>
          Blended score {(alert.fraud_probability * 100).toFixed(1)}%
        </span>}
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
    <div className="app-shell" style={{ background: "#F9FAFB" }}>
      <div className="app-container">

        {/* ── Header ── */}
        <header className="app-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem" }}>
          <div>
            <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#111827", letterSpacing: "-0.02em" }}>
              P.A.A.M.S — Fraud Detection System
            </h1>
            <p style={{ color: "#6B7280", marginTop: 4, fontSize: "0.85rem" }}>
              Real-time Predictive Analytics for Anomaly & Malicious Surveillance
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ background: "#FFF7ED", color: "#9A3412", fontSize: "0.72rem", fontWeight: 700, padding: "3px 9px", borderRadius: 20, border: "1px solid #FED7AA" }}>
              SYNTHETIC DEMO DATA
            </span>
            {wsIndicator}
            <span style={{ background: "#DBEAFE", color: "#1D4ED8", fontSize: "0.75rem", fontWeight: 600, padding: "3px 10px", borderRadius: 20, border: "1px solid #BFDBFE" }}>
              System Online
            </span>
          </div>
        </header>

        {/* ── Tabs ── */}
        <div className="app-tabs" style={{ display: "flex", gap: "0.75rem", marginBottom: "2rem" }}>
          {[
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "fraud_data", label: "Fraud Data & Actions", icon: List },
            { id: "model", label: "Model Performance", icon: TrendingUp },
            { id: "quantum", label: "Quantum Lab Guide", icon: Activity },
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

            <div className="dashboard-layout">
              {/* Chart */}
              <div style={{ background: "white", padding: "1.5rem", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,0.08)", border: "1px solid #F3F4F6" }}>
                <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#111827", marginBottom: "0.25rem" }}>
                  Fraud Alert Rate by Hour of Day
                </h2>
                <p style={{ color: "#6B7280", fontSize: "0.75rem", marginBottom: "0.8rem" }}>
                  Alerts ÷ transactions; hover to see both counts. One percentage scale keeps the ratio honest.
                </p>
                <div style={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F3F4F6" />
                      <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 11 }} />
                      <YAxis domain={[0, "auto"]} axisLine={false} tickLine={false} tick={{ fill: "#9CA3AF", fontSize: 11 }} tickFormatter={value => `${value}%`} />
                      <Tooltip content={<FraudRateTooltip />} />
                      <Legend iconType="circle" />
                      <Line type="monotone" dataKey="fraud_rate_pct" stroke="#DC2626" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} name="Fraud alert rate" />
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
                      {["Severity", "Merchant", "Amount", "Classical / Quantum / Blend", "Risk Factors", "Time", "Recommended Action"].map(h => (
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
                          <td style={{ padding: "0.75rem 1rem", whiteSpace: "nowrap", fontSize: "0.75rem" }}>
                            <span style={{ color: "#1D4ED8" }}>{alert.classical_fraud_probability == null ? "—" : `${(alert.classical_fraud_probability * 100).toFixed(0)}%`}</span>
                            <span style={{ color: "#94A3B8" }}> / </span>
                            <span style={{ color: "#7E22CE" }}>{alert.quantum_fraud_probability == null ? "—" : `${(alert.quantum_fraud_probability * 100).toFixed(0)}%`}</span>
                            <span style={{ color: "#94A3B8" }}> / </span>
                            <strong>{alert.fraud_probability == null ? "—" : `${(alert.fraud_probability * 100).toFixed(0)}%`}</strong>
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
              <h2 style={{ fontWeight: 700, color: "#111827", marginBottom: "0.5rem" }}>ML Model Performance</h2>
              <p style={{ color: "#92400E", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "0.75rem 1rem", marginBottom: "1rem", fontSize: "0.84rem", lineHeight: 1.5 }}>
                Demo only: every score uses synthetic data and rule-generated labels. The classical reports use 20 test rows; the quantum report uses its own 40-row holdout. These results do not establish real-world fraud detection or quantum advantage.
              </p>
              {!modelMetrics
                ? <p style={{ color: "#9CA3AF" }}>Loading metrics…</p>
                : Object.entries(modelMetrics).map(([name, m]) => (
                  <div key={name} style={{ marginBottom: "1.5rem", paddingBottom: "1.5rem", borderBottom: "1px solid #F3F4F6" }}>
                    <h3 style={{ fontWeight: 700, color: "#1D4ED8", marginBottom: "0.75rem" }}>{name}</h3>
                    {m.kind === "quantum" && <p style={{ color: "#475569", fontSize: "0.82rem", marginBottom: "0.75rem" }}>
                      {m.qubits} simulated qubits · {m.support} held-out synthetic rows · features: {(m.encoded_features || []).join(", ")}
                    </p>}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px,1fr))", gap: "0.75rem" }}>
                      {[
                        ["Accuracy", ((m.accuracy || 0) * 100).toFixed(1) + "%"],
                        ["Precision", ((m.kind === "quantum" ? m.precision : m.report?.["1"]?.precision || 0) * 100).toFixed(1) + "%"],
                        ["Recall", ((m.kind === "quantum" ? m.recall : m.report?.["1"]?.recall || 0) * 100).toFixed(1) + "%"],
                        ["F1 Score", ((m.kind === "quantum" ? m.f1 : m.report?.["1"]?.["f1-score"] || 0) * 100).toFixed(1) + "%"],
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

        {activeTab === "quantum" && (
          <div style={{ display: "grid", gap: "1.25rem" }}>
            <div style={{ background: "white", borderRadius: 12, padding: "1.5rem", boxShadow: "0 1px 6px rgba(0,0,0,0.08)" }}>
              <h2 style={{ fontWeight: 700, color: "#111827", marginBottom: "0.6rem" }}>How the quantum model participates in fraud scoring</h2>
              <p style={{ color: "#4B5563", lineHeight: 1.7 }}>
                Each transaction is now scored by two paths. The existing scikit-learn model produces a classical risk probability. A Qiskit statevector simulator encodes four transaction features into a quantum feature map. A logistic classifier trained on quantum-kernel similarities returns a quantum probability. The alert score is an equal-weight average of those two probabilities.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px,1fr))", gap: "1rem", marginTop: "1.25rem" }}>
                {[
                  ["Four input features", "Amount (log-scaled), distance, international flag, and rapid-fire flag are scaled to angles from 0 to π. Each angle controls rotations on one of four qubits."],
                  ["Circuit and entanglement", "The circuit applies Hadamard and data-dependent rotations, then entangling CNOT and phase gates. This creates a statevector whose amplitudes depend on the combination of transaction features."],
                  ["Quantum kernel", "The model compares a transaction's statevector with labeled training statevectors. Squared overlap (fidelity) is the kernel similarity. A logistic classifier learns how those similarities separate the two synthetic classes."],
                  ["Quantum risk number", "The quantum fraud probability is the classifier's estimated class-1 probability from the fidelity similarities. It is a model output, not a qubit measurement count and not proof a transaction is fraudulent."],
                  ["Blended alert score", "The displayed fraud_probability is 50% classical probability + 50% quantum-kernel probability. The current demo alerts when that average is at least 50%. The two component scores are shown separately on each alert."],
                  ["State vector", "For a single qubit, [a, b] are probability amplitudes for |0⟩ and |1⟩. In the older H|0⟩ teaching exercise, both are about 0.7071. The fraud model uses a four-qubit statevector internally."],
                  ["Probability", "Square each amplitude's magnitude: |0.7071|² ≈ 0.5. This means a 50% chance of measuring that outcome."],
                  ["Shot counts", "A 1,024-shot run of a 50/50 state might show 507 zeros and 517 ones. Counts vary by sampling; they should add to 1,024."],
                  ["Bell-state result", "The entangled pair ideally gives 00 and 11 about 50% each, and never 01 or 10. The paired outcomes are correlated."],
                  ["Training label caveat", "This demo trains the quantum classifier on generated rows labeled by a simple synthetic rule. It demonstrates the end-to-end model path; it is not trained on verified, real fraud outcomes."],
                  ["Accuracy / precision / recall / F1", "These summarize held-out synthetic examples only. They are not per-transaction outputs and do not establish real-world accuracy or quantum advantage."],
                ].map(([title, body]) => (
                  <div key={title} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 9, padding: "1rem" }}>
                    <h3 style={{ color: "#1D4ED8", fontWeight: 700, marginBottom: "0.45rem" }}>{title}</h3>
                    <p style={{ color: "#475569", fontSize: "0.86rem", lineHeight: 1.6 }}>{body}</p>
                  </div>
                ))}
              </div>
              <p style={{ color: "#64748B", fontSize: "0.84rem", marginTop: "1rem" }}>
                Presentation summary: “We encode four transaction signals into four simulated qubits. Entangling gates create a feature map. A fidelity kernel compares that quantum representation to labeled examples, and a logistic classifier turns similarity into a quantum risk score. We blend that score equally with the classical model and show both.” This is a hybrid educational prototype running in classical simulation, not quantum hardware or a demonstrated advantage.
              </p>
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
