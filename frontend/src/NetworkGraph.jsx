import { useRef, useEffect, useMemo, useState } from "react";
import cytoscape from "cytoscape";

/**
 * Cytoscape.js network graph — refined, dark-themed energy visualization.
 */

const ZONE_COLORS = {
  A: "#00ff88",
  B: "#0088ff",
  C: "#ff8800",
};

const STATUS_BG = {
  selling: "#0d2818",
  buying: "#2d0f1a",
  idle: "#0d1117",
};

const STATUS_BORDER = {
  selling: "#00ff88",
  buying: "#ff3366",
  idle: "#2d3f56",
};

function buildElements(nodes, trades) {
  const cyNodes = nodes.map((node) => {
    const zoneColor = ZONE_COLORS[node.zone] || ZONE_COLORS.A;
    const absNet = Math.abs(node.net_energy);
    // Much smaller sizing: 28–48px range
    const size = Math.max(28, Math.min(48, 28 + absNet * 0.5));

    return {
      data: {
        id: `n${node.node_id}`,
        label: node.name,
        zone: node.zone,
        role: node.role,
        status: node.status,
        net_energy: node.net_energy,
        current_production: node.current_production,
        current_consumption: node.current_consumption,
        nodeSize: size,
        bgColor: STATUS_BG[node.status] || STATUS_BG.idle,
        borderColor: STATUS_BORDER[node.status] || STATUS_BORDER.idle,
        zoneColor,
      },
      classes: [node.zone, node.status],
    };
  });

  const cyEdges = trades.map((trade, i) => ({
    data: {
      id: `e${i}`,
      source: `n${trade.seller_id}`,
      target: `n${trade.buyer_id}`,
      energy_kwh: trade.energy_kwh,
      price_per_kwh: trade.price_per_kwh,
      settled: trade.settled,
      edgeLabel: `${trade.energy_kwh} kWh`,
      edgeWidth: Math.max(1.5, Math.min(5, trade.energy_kwh / 8)),
    },
  }));

  return [...cyNodes, ...cyEdges];
}

const stylesheet = [
  {
    selector: "node",
    style: {
      label: "",
      width: "data(nodeSize)",
      height: "data(nodeSize)",
      "background-color": "data(bgColor)",
      "border-width": 1.5,
      "border-color": "data(borderColor)",
      "border-opacity": 0.7,
      "text-valign": "center",
      "text-halign": "center",
      "text-wrap": "ellipsis",
      "text-max-width": "60px",
      "font-size": "8px",
      "font-family": "'JetBrains Mono', monospace",
      "font-weight": 600,
      color: "#c9d1d9",
      shape: "ellipse",
      "background-opacity": 1,
      "overlay-opacity": 0,
      "shadow-blur": 12,
      "shadow-color": "data(borderColor)",
      "shadow-opacity": 0.3,
      "shadow-offset-x": 0,
      "shadow-offset-y": 0,
      "transition-property": "border-width, shadow-blur, shadow-opacity",
      "transition-duration": "0.2s",
    },
  },
  {
    selector: "node.selling",
    style: {
      "border-color": "#00ff88",
      "shadow-color": "rgba(0,255,136,0.25)",
      "shadow-blur": 16,
    },
  },
  {
    selector: "node.buying",
    style: {
      "border-color": "#ff3366",
      "shadow-color": "rgba(255,51,102,0.25)",
      "shadow-blur": 16,
    },
  },
  {
    selector: "node:selected",
    style: {
      "border-width": 2.5,
      "border-color": "#e2e8f0",
      "shadow-blur": 24,
      "shadow-opacity": 0.5,
      "shadow-color": "#e2e8f0",
    },
  },
  {
    selector: "node:active",
    style: {
      "overlay-opacity": 0,
    },
  },
  {
    selector: "edge",
    style: {
      width: "data(edgeWidth)",
      "line-color": "rgba(0,255,136,0.2)",
      "target-arrow-color": "rgba(0,255,136,0.5)",
      "target-arrow-shape": "triangle",
      "arrow-scale": 0.6,
      "curve-style": "bezier",
      label: "data(edgeLabel)",
      "font-size": "7px",
      "font-family": "'JetBrains Mono', monospace",
      color: "#3a4a5c",
      "text-rotation": "autorotate",
      "text-margin-y": -8,
      "text-outline-width": 1.5,
      "text-outline-color": "#0a0c10",
      opacity: 0.75,
      "line-style": "dashed",
      "line-dash-pattern": [6, 4],
      "line-dash-offset": 0,
    },
  },
  {
    selector: "edge[?settled]",
    style: {
      "line-color": "rgba(0,255,136,0.25)",
      "target-arrow-color": "rgba(0,255,136,0.6)",
    },
  },
];

export default function NetworkGraph({ nodes, trades, selectedNode, onSelectNode }) {
  const containerRef = useRef(null);
  const cyRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);
  const positionsRef = useRef({});

  const elements = useMemo(() => buildElements(nodes, trades), [nodes, trades]);

  // Init cytoscape
  useEffect(() => {
    if (!containerRef.current) return;

    const cy = cytoscape({
      container: containerRef.current,
      style: stylesheet,
      layout: { name: "preset" },
      elements: [],
      minZoom: 0.4,
      maxZoom: 2.5,
      userZoomingEnabled: true,
      userPanningEnabled: true,
      boxSelectionEnabled: false,
      autoungrabify: false,
      wheelSensitivity: 0.3,
    });

    cy.on("tap", "node", (evt) => {
      const nodeId = parseInt(evt.target.id().replace("n", ""), 10);
      onSelectNode(selectedNode === nodeId ? null : nodeId);
    });

    cy.on("tap", (evt) => {
      if (evt.target === cy) onSelectNode(null);
    });

    // Save position on drag end
    cy.on("dragfree", "node", (evt) => {
      const n = evt.target;
      positionsRef.current[n.id()] = { ...n.position() };
    });

    cy.on("mouseover", "node", (evt) => {
      const node = evt.target;
      const d = node.data();
      const pos = node.renderedPosition();
      setTooltip({
        x: pos.x, y: pos.y,
        name: d.label, zone: d.zone, role: d.role, status: d.status,
        production: d.current_production, consumption: d.current_consumption,
        net: d.net_energy,
      });
    });

    cy.on("mouseout", "node", () => setTooltip(null));

    // Animate edge dash offset for energy flow effect
    const animInterval = setInterval(() => {
      if (!cy || cy.destroyed()) return;
      cy.edges().forEach((edge) => {
        const cur = edge.numericStyle("line-dash-offset") || 0;
        edge.style("line-dash-offset", cur + 1);
      });
    }, 60);

    cyRef.current = cy;
    return () => {
      clearInterval(animInterval);
      cy.destroy();
      cyRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Update elements
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const existingNodeIds = new Set();
    cy.nodes().forEach((n) => existingNodeIds.add(n.id()));

    const newNodeIds = new Set();
    const newEdgeIds = new Set();
    const nodesToLayout = [];

    elements.forEach((el) => {
      const id = el.data.id;
      const isNode = id.startsWith("n");

      if (isNode) newNodeIds.add(id);
      else newEdgeIds.add(id);

      const existing = cy.getElementById(id);
      if (existing.length > 0) {
        existing.data(el.data);
        if (el.classes) existing.classes(el.classes);
      } else {
        cy.add(el);
        if (isNode) {
          // Restore saved position or flag for layout
          if (positionsRef.current[id]) {
            cy.getElementById(id).position(positionsRef.current[id]);
          } else {
            nodesToLayout.push(id);
          }
        }
      }
    });

    // Remove stale
    cy.nodes().forEach((n) => { if (!newNodeIds.has(n.id())) n.remove(); });
    cy.edges().forEach((e) => { if (!newEdgeIds.has(e.id())) e.remove(); });

    // Layout only new nodes
    if (nodesToLayout.length > 0) {
      const w = containerRef.current?.offsetWidth || 700;
      const h = containerRef.current?.offsetHeight || 420;

      // Group all nodes by zone for layout
      const zoneGroups = { A: [], B: [], C: [] };
      cy.nodes().forEach((n) => {
        const z = n.data("zone");
        if (zoneGroups[z]) zoneGroups[z].push(n);
      });

      const zoneCenters = {
        A: { cx: w * 0.22, cy: h * 0.5 },
        B: { cx: w * 0.50, cy: h * 0.5 },
        C: { cx: w * 0.78, cy: h * 0.5 },
      };

      Object.entries(zoneGroups).forEach(([zone, zNodes]) => {
        if (zNodes.length === 0) return;
        const { cx, cy: centerY } = zoneCenters[zone];
        const r = 50 + zNodes.length * 18;
        zNodes.forEach((n, i) => {
          // Only reposition if this is a new node without saved position
          if (positionsRef.current[n.id()]) return;
          const angle = (2 * Math.PI * i) / zNodes.length - Math.PI / 2;
          const x = zNodes.length === 1 ? cx : cx + r * Math.cos(angle);
          const y = zNodes.length === 1 ? centerY : centerY + r * Math.sin(angle);
          n.position({ x, y });
          positionsRef.current[n.id()] = { x, y };
        });
      });

      cy.fit(undefined, 50);
    }
  }, [elements]);

  // Sync selection
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().forEach((n) => {
      const id = parseInt(n.id().replace("n", ""), 10);
      if (selectedNode === id) n.select(); else n.unselect();
    });
  }, [selectedNode]);

  return (
    <div className="network-graph-wrap">
      <div ref={containerRef} className="network-graph-container" />

      {tooltip && (
        <div className="graph-tooltip" style={{ left: tooltip.x + 14, top: tooltip.y - 12 }}>
          <div className="graph-tooltip-name">{tooltip.name}</div>
          <div className="graph-tooltip-meta">
            <span className={`zone-badge zone-${tooltip.zone}`}>{tooltip.zone}</span>
            <span className="role-badge">{tooltip.role}</span>
            <span className={`status-badge status-${tooltip.status}`}>{tooltip.status}</span>
          </div>
          <div className="graph-tooltip-stats">
            <div><span className="stat-label">prod</span><span className="stat-val positive">{tooltip.production.toFixed(1)}</span></div>
            <div><span className="stat-label">cons</span><span className="stat-val negative">{tooltip.consumption.toFixed(1)}</span></div>
            <div>
              <span className="stat-label">net</span>
              <span className={`stat-val ${tooltip.net >= 0 ? "positive" : "negative"}`}>
                {tooltip.net > 0 ? "+" : ""}{tooltip.net.toFixed(1)}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="graph-legend">
        <div className="legend-item"><span className="legend-dot" style={{ background: "#00ff88" }} /><span>selling / zone A</span></div>
        <div className="legend-item"><span className="legend-dot" style={{ background: "#ff3366" }} /><span>buying</span></div>
        <div className="legend-item"><span className="legend-dot" style={{ background: "#0088ff" }} /><span>zone B</span></div>
        <div className="legend-item"><span className="legend-dot" style={{ background: "#ff8800" }} /><span>zone C</span></div>
        <div className="legend-item"><span className="legend-dot idle-dot" /><span>idle</span></div>
        <div className="legend-item legend-tip">drag to rearrange · scroll to zoom</div>
      </div>
    </div>
  );
}
