import { useState, useEffect, useRef } from "react";
import NetworkGraph from "./NetworkGraph";
import PriceChart from "./PriceChart";
import Landing from "./Landing";
import "./App.css";

const API = "http://localhost:8000";

const HOURS = [
  "12am", "1am", "2am", "3am", "4am", "5am", "6am", "7am", "8am", "9am", "10am", "11am",
  "12pm", "1pm", "2pm", "3pm", "4pm", "5pm", "6pm", "7pm", "8pm", "9pm", "10pm", "11pm",
];

function Simulator() {
  const [state, setState] = useState({
    hour: 6, simulation_running: false,
    nodes: [], offers: [], requests: [], trades: [],
  });
  const [selectedNode, setSelectedNode] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState("");
  const [priceHistory, setPriceHistory] = useState([]);
  const intervalRef = useRef(null);
  const lastRecordedHourRef = useRef(null);

  const [form, setForm] = useState({
    name: "", zone: "A", role: "consumer",
    base_production_kwh: 0, base_consumption_kwh: 20,
  });

  const fetchState = async () => {
    try {
      const res = await fetch(`${API}/state`);
      const data = await res.json();
      setState(data);
      setError("");
    } catch {
      setError("backend offline");
    }
  };

  useEffect(() => {
    fetchState();
    intervalRef.current = setInterval(fetchState, 2000);
    return () => clearInterval(intervalRef.current);
  }, []);

  // Auto-register starter nodes on first load if empty
  useEffect(() => {
    const bootstrap = async () => {
      try {
        const res = await fetch(`${API}/state`);
        const data = await res.json();
        if (data.nodes && data.nodes.length > 0) return; // already populated

        const starterNodes = [
          { name: "solar-farm-1", zone: "A", role: "producer", base_production_kwh: 40, base_consumption_kwh: 2 },
          { name: "solar-farm-2", zone: "B", role: "producer", base_production_kwh: 35, base_consumption_kwh: 3 },
          { name: "house-A1", zone: "A", role: "consumer", base_production_kwh: 0, base_consumption_kwh: 25 },
          { name: "house-B1", zone: "B", role: "consumer", base_production_kwh: 0, base_consumption_kwh: 20 },
          { name: "house-C1", zone: "C", role: "consumer", base_production_kwh: 0, base_consumption_kwh: 22 },
          { name: "prosumer-C1", zone: "C", role: "prosumer", base_production_kwh: 18, base_consumption_kwh: 14 },
        ];

        for (const node of starterNodes) {
          await fetch(`${API}/nodes/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(node),
          });
        }

        // Auto-start simulation
        await fetch(`${API}/simulation/start`, { method: "POST" });
        await fetchState();
      } catch {
        // Backend might not be up yet, that's fine
      }
    };
    bootstrap();
  }, []);

  const doAction = async (url, method = "POST", body = null) => {
    setLoading(url);
    try {
      const opts = { method };
      if (body) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(`${API}${url}`, opts);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || res.statusText);
      }
      await fetchState();
    } catch (e) {
      setError(e.message);
    }
    setLoading("");
  };

  const addNode = () => {
    if (!form.name.trim()) return;
    doAction("/nodes/register", "POST", form);
    setForm({ ...form, name: "" });
  };

  const setRole = (role) => {
    if (role === "producer") {
      setForm({ ...form, role, base_production_kwh: 35, base_consumption_kwh: 2 });
    } else if (role === "consumer") {
      setForm({ ...form, role, base_production_kwh: 0, base_consumption_kwh: 25 });
    } else {
      setForm({ ...form, role, base_production_kwh: 20, base_consumption_kwh: 15 });
    }
  };

  const avgPrice = state.trades.length > 0
    ? state.trades.reduce((s, t) => s + t.price_per_kwh, 0) / state.trades.length
    : 0;
  const settledCount = state.trades.filter((t) => t.settled).length;

  // Track price history — record every individual trade price for stock-ticker feel
  const tradeSignatureRef = useRef("");
  useEffect(() => {
    if (state.trades.length === 0) return;
    // Build a signature to detect new trade data
    const sig = state.trades.map((t) => `${t.buyer_id}-${t.seller_id}-${t.energy_kwh}-${state.hour}`).join("|");
    if (sig === tradeSignatureRef.current) return;
    tradeSignatureRef.current = sig;

    // Add each trade as a separate data point
    const newPoints = state.trades.map((t) => ({
      hour: state.hour,
      price: t.price_per_kwh,
      volume: t.energy_kwh,
    }));
    setPriceHistory((prev) => [...prev, ...newPoints]);
  }, [state.trades, state.hour]);

  const detail = selectedNode
    ? state.nodes.find((n) => n.node_id === selectedNode)
    : null;
  const detailOffer = detail
    ? state.offers.find((o) => o.seller_id === detail.node_id)
    : null;
  const detailRequest = detail
    ? state.requests.find((r) => r.buyer_id === detail.node_id)
    : null;

  return (
    <div className="sim-layout">
      {/* Header */}
      <header className="header">
        <div className="header-left">
          <h1>nashenergy</h1>
          <div className="sim-clock">
            <span className="hour">{HOURS[state.hour]}</span>
            <span>h{state.hour}</span>
          </div>
          <div className="sim-status">
            <span className={`dot ${state.simulation_running ? "active" : ""}`} />
            <span>{state.simulation_running ? "live" : "stopped"}</span>
          </div>
        </div>
        <div className="price-ticker">
          clearing<span className="price">${avgPrice.toFixed(4)}</span>/kwh
        </div>
      </header>

      {/* Sidebar */}
      <aside className="sidebar">
        {error && <div className="error-banner">{error}</div>}

        <div className="panel">
          <div className="panel-title">add node</div>
          <div className="form-field">
            <label>name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="house-01"
              onKeyDown={(e) => e.key === "Enter" && addNode()}
            />
          </div>
          <div className="form-row">
            <div className="form-field">
              <label>zone</label>
              <select value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })}>
                <option>A</option><option>B</option><option>C</option>
              </select>
            </div>
            <div className="form-field">
              <label>role</label>
              <select value={form.role} onChange={(e) => setRole(e.target.value)}>
                <option value="producer">producer</option>
                <option value="consumer">consumer</option>
                <option value="prosumer">prosumer</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-field">
              <label>peak prod</label>
              <input type="number" value={form.base_production_kwh}
                onChange={(e) => setForm({ ...form, base_production_kwh: +e.target.value })} />
            </div>
            <div className="form-field">
              <label>peak cons</label>
              <input type="number" value={form.base_consumption_kwh}
                onChange={(e) => setForm({ ...form, base_consumption_kwh: +e.target.value })} />
            </div>
          </div>
          <button className="btn accent" onClick={addNode} disabled={!form.name.trim() || !!loading}>
            + register node
          </button>
        </div>

        <div className="panel">
          <div className="panel-title">simulation</div>
          <div className="btn-group">
            <button className="btn accent" onClick={() => doAction("/simulation/start")}
              disabled={state.simulation_running || !!loading}>start</button>
            <button className="btn danger" onClick={() => doAction("/simulation/stop")}
              disabled={!state.simulation_running || !!loading}>stop</button>
          </div>
          <button className="btn" onClick={() => doAction("/run_market")}
            disabled={!!loading || state.offers.length === 0 || state.requests.length === 0}>
            {loading === "/run_market" ? "settling..." : "run market"}
          </button>
        </div>

        <div className="panel">
          <div className="panel-title">market stats</div>
          <div className="stats-row"><span className="stats-label">nodes</span><span className="stats-value">{state.nodes.length}</span></div>
          <div className="stats-row"><span className="stats-label">offers</span><span className="stats-value">{state.offers.length}</span></div>
          <div className="stats-row"><span className="stats-label">requests</span><span className="stats-value">{state.requests.length}</span></div>
          <div className="stats-row"><span className="stats-label">trades</span><span className="stats-value">{state.trades.length}</span></div>
          <div className="stats-row"><span className="stats-label">on-chain</span><span className="stats-value">{settledCount}</span></div>
          <div className="stats-row"><span className="stats-label">kwh traded</span><span className="stats-value">{state.trades.reduce((s, t) => s + t.energy_kwh, 0).toFixed(1)}</span></div>
        </div>
      </aside>

      {/* Main */}
      <main className="main">
        {/* Network Graph */}
        <div>
          <div className="section-title">energy network</div>
          {state.nodes.length === 0 ? (
            <div className="empty-state">
              no nodes registered
              <div className="hint">add nodes from the sidebar to visualize the network</div>
            </div>
          ) : (
            <NetworkGraph
              nodes={state.nodes}
              trades={state.trades}
              selectedNode={selectedNode}
              onSelectNode={setSelectedNode}
            />
          )}
        </div>

        {/* Price Chart */}
        <div>
          <div className="section-title">clearing price $/kwh</div>
          <PriceChart priceHistory={priceHistory} currentHour={state.hour} />
        </div>

        {/* Node cards row */}
        {state.nodes.length > 0 && (
          <div>
            <div className="section-title">nodes ({state.nodes.length})</div>
            <div className="node-grid">
              {state.nodes.map((node) => {
                const maxE = Math.max(Math.abs(node.net_energy), node.current_production, node.current_consumption, 1);
                const barW = Math.min(100, (Math.abs(node.net_energy) / maxE) * 100);
                return (
                  <div key={node.node_id}
                    className={`node-card ${node.status} ${selectedNode === node.node_id ? "selected" : ""}`}
                    onClick={() => setSelectedNode(selectedNode === node.node_id ? null : node.node_id)}>
                    <div className="node-header">
                      <div>
                        <div className="node-name">{node.name}</div>
                        <div className="node-role">{node.role}</div>
                      </div>
                      <div className="node-meta">
                        <span className={`node-zone zone-${node.zone}`}>{node.zone}</span>
                        <button className="node-remove" onClick={(e) => {
                          e.stopPropagation();
                          doAction(`/nodes/${node.node_id}`, "DELETE");
                          if (selectedNode === node.node_id) setSelectedNode(null);
                        }}>x</button>
                      </div>
                    </div>
                    <div className="node-energy">
                      <div className="energy-bar-container">
                        <div className={`energy-bar ${node.net_energy >= 0 ? "positive" : "negative"}`}
                          style={{ width: `${barW}%` }} />
                      </div>
                      <div className="node-stats">
                        <span className={`node-net ${node.net_energy > 0.5 ? "positive" : node.net_energy < -0.5 ? "negative" : "neutral"}`}>
                          {node.net_energy > 0 ? "+" : ""}{node.net_energy.toFixed(1)} kwh
                        </span>
                        <span className={`node-status-label ${node.status}`}>{node.status}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Node Detail */}
        {detail && (
          <div className="node-detail">
            <div className="detail-header">
              <h3>{detail.name} / {detail.zone} / {detail.role}</h3>
              <button className="detail-close" onClick={() => setSelectedNode(null)}>x</button>
            </div>
            <div className="detail-grid">
              <div className="detail-stat">
                <span className="label">production</span>
                <span className="value positive">{detail.current_production.toFixed(1)}</span>
              </div>
              <div className="detail-stat">
                <span className="label">consumption</span>
                <span className="value negative">{detail.current_consumption.toFixed(1)}</span>
              </div>
              <div className="detail-stat">
                <span className="label">net energy</span>
                <span className={`value ${detail.net_energy >= 0 ? "positive" : "negative"}`}>
                  {detail.net_energy > 0 ? "+" : ""}{detail.net_energy.toFixed(2)} kwh
                </span>
              </div>
              <div className="detail-stat">
                <span className="label">status</span>
                <span className="value">{detail.status}</span>
              </div>
              {detailOffer && (<>
                <div className="detail-stat"><span className="label">offering</span><span className="value">{detailOffer.energy_kwh} kwh</span></div>
                <div className="detail-stat"><span className="label">min price</span><span className="value">${detailOffer.min_price_per_kwh.toFixed(4)}</span></div>
              </>)}
              {detailRequest && (<>
                <div className="detail-stat"><span className="label">requesting</span><span className="value">{detailRequest.energy_kwh} kwh</span></div>
                <div className="detail-stat"><span className="label">max price</span><span className="value">${detailRequest.max_price_per_kwh.toFixed(4)}</span></div>
              </>)}
            </div>
          </div>
        )}

        {/* Trades */}
        <div>
          <div className="section-title">trades ({state.trades.length})</div>
          {state.trades.length === 0 ? (
            <div className="empty-state">no trades yet<div className="hint">start simulation, then run market</div></div>
          ) : (
            <div className="trades-log">
              <table>
                <thead>
                  <tr>
                    <th>buyer</th><th>seller</th><th>kwh</th><th>$/kwh</th>
                    <th>total</th><th>zone</th><th>status</th><th>tx</th>
                  </tr>
                </thead>
                <tbody>
                  {state.trades.map((t, i) => (
                    <tr key={i}>
                      <td>#{t.buyer_id}</td>
                      <td>#{t.seller_id}</td>
                      <td>{t.energy_kwh}</td>
                      <td>${t.price_per_kwh.toFixed(4)}</td>
                      <td>${t.total_cost.toFixed(4)}</td>
                      <td><span className={`node-zone zone-${t.zone}`}>{t.zone}</span></td>
                      <td><span className={t.settled ? "trade-settled" : "trade-failed"}>{t.settled ? "on-chain" : "failed"}</span></td>
                      <td className="tx-hash">{t.tx_hash ? `${t.tx_hash.slice(0, 10)}...` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function App() {
  const [page, setPage] = useState("landing");

  return (
    <div className="app">
      {page === "landing" ? (
        <Landing onEnterSimulator={() => setPage("simulator")} />
      ) : (
        <Simulator />
      )}
    </div>
  );
}

export default App;
