import { useRef, useEffect } from "react";

/**
 * Canvas-rendered price ticker — looks like a stock chart.
 * Shows every individual trade price as a data point with volume bars.
 */

const COLORS = {
    bg: "#0a0c10",
    grid: "#111820",
    axis: "#1b2332",
    text: "#3a4a5c",
    lineUp: "#00ff88",
    lineDown: "#ff3366",
    glowUp: "rgba(0,255,136,0.12)",
    glowDown: "rgba(255,51,102,0.12)",
    fillUp: "rgba(0,255,136,0.04)",
    fillDown: "rgba(255,51,102,0.04)",
    dotUp: "#00ff88",
    dotDown: "#ff3366",
    volume: "rgba(0,255,136,0.15)",
    volumeDown: "rgba(255,51,102,0.15)",
    avgLine: "rgba(0,136,255,0.3)",
    avgText: "#0088ff",
    currentPrice: "#e2e8f0",
    crosshair: "rgba(255,255,255,0.05)",
};

export default function PriceChart({ priceHistory, currentHour }) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;

        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);

        const W = rect.width;
        const H = rect.height;
        const padL = 56;
        const padR = 60;
        const padT = 16;
        const padB = 28;
        const chartW = W - padL - padR;
        const chartH = H - padT - padB;
        const volumeH = chartH * 0.2; // bottom 20% for volume bars

        // Clear
        ctx.fillStyle = COLORS.bg;
        ctx.fillRect(0, 0, W, H);

        const data = priceHistory || [];

        if (data.length === 0) {
            ctx.fillStyle = COLORS.text;
            ctx.font = "11px 'JetBrains Mono', monospace";
            ctx.textAlign = "center";
            ctx.fillText("waiting for trades...", W / 2, H / 2);
            return;
        }

        // Price range with padding
        const prices = data.map((d) => d.price);
        const volumes = data.map((d) => d.volume || 0);
        const minP = Math.max(0, Math.min(...prices) * 0.97);
        const maxP = Math.max(...prices) * 1.03;
        const rangeP = maxP - minP || 0.01;
        const maxVol = Math.max(...volumes, 1);

        // X: spread points evenly across chart width (scrolling ticker feel)
        const maxVisible = 60; // max points visible
        const visibleData = data.slice(-maxVisible);
        const toX = (i) => padL + (i / Math.max(visibleData.length - 1, 1)) * chartW;
        const toY = (price) => padT + (1 - (price - minP) / rangeP) * (chartH - volumeH);
        const toVolY = (vol) => H - padB - (vol / maxVol) * volumeH;

        // Horizontal grid lines (subtle)
        const gridSteps = 4;
        for (let i = 0; i <= gridSteps; i++) {
            const price = minP + (rangeP * i) / gridSteps;
            const y = toY(price);

            ctx.strokeStyle = COLORS.grid;
            ctx.lineWidth = 0.5;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(W - padR, y);
            ctx.stroke();

            ctx.fillStyle = COLORS.text;
            ctx.font = "8px 'JetBrains Mono', monospace";
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            ctx.fillText(`$${price.toFixed(3)}`, padL - 6, y);
        }

        // Volume bars
        visibleData.forEach((d, i) => {
            if (!d.volume) return;
            const x = toX(i);
            const barW = Math.max(2, chartW / visibleData.length * 0.6);
            const barH = H - padB - toVolY(d.volume);
            const isUp = i === 0 || d.price >= visibleData[Math.max(0, i - 1)].price;

            ctx.fillStyle = isUp ? COLORS.volume : COLORS.volumeDown;
            ctx.fillRect(x - barW / 2, H - padB - barH, barW, barH);
        });

        // Build points
        const points = visibleData.map((d, i) => ({
            x: toX(i),
            y: toY(d.price),
            price: d.price,
            up: i === 0 || d.price >= visibleData[Math.max(0, i - 1)].price,
        }));

        if (points.length < 2) {
            // Single point — just draw it
            const p = points[0];
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.dotUp;
            ctx.fill();

            ctx.fillStyle = COLORS.currentPrice;
            ctx.font = "10px 'JetBrains Mono', monospace";
            ctx.textAlign = "left";
            ctx.fillText(`$${p.price.toFixed(4)}`, p.x + 8, p.y);
            return;
        }

        // Area fill with gradient
        ctx.beginPath();
        ctx.moveTo(points[0].x, H - padB - volumeH);
        points.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(points[points.length - 1].x, H - padB - volumeH);
        ctx.closePath();

        const lastUp = points[points.length - 1].up;
        const grad = ctx.createLinearGradient(0, padT, 0, H - padB - volumeH);
        grad.addColorStop(0, lastUp ? "rgba(0,255,136,0.06)" : "rgba(255,51,102,0.06)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.fill();

        // Main line — segment coloring (green up, red down)
        for (let i = 1; i < points.length; i++) {
            const prev = points[i - 1];
            const cur = points[i];

            // Glow
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.strokeStyle = cur.up ? COLORS.glowUp : COLORS.glowDown;
            ctx.lineWidth = 5;
            ctx.lineCap = "round";
            ctx.stroke();

            // Crisp line
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.strokeStyle = cur.up ? COLORS.lineUp : COLORS.lineDown;
            ctx.lineWidth = 1.5;
            ctx.lineCap = "round";
            ctx.stroke();
        }

        // Average line
        const avg = prices.reduce((s, p) => s + p, 0) / prices.length;
        const avgY = toY(avg);
        ctx.strokeStyle = COLORS.avgLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padL, avgY);
        ctx.lineTo(W - padR, avgY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Dots at each point (small)
        points.forEach((p) => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
            ctx.fillStyle = p.up ? COLORS.dotUp : COLORS.dotDown;
            ctx.fill();
        });

        // Current price callout (right side)
        const last = points[points.length - 1];
        const priceColor = last.up ? COLORS.lineUp : COLORS.lineDown;

        // Price label box on right
        const labelText = `$${last.price.toFixed(4)}`;
        ctx.font = "10px 'JetBrains Mono', monospace";
        const labelW = ctx.measureText(labelText).width + 12;
        const labelH = 18;
        const labelX = W - padR + 4;
        const labelY = last.y - labelH / 2;

        ctx.fillStyle = priceColor === COLORS.lineUp ? "rgba(0,255,136,0.1)" : "rgba(255,51,102,0.1)";
        ctx.strokeStyle = priceColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(labelX, labelY, labelW, labelH, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = priceColor;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, labelX + 6, last.y);

        // Horizontal crosshair from last point
        ctx.strokeStyle = COLORS.crosshair;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(W - padR, last.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Avg label
        ctx.fillStyle = COLORS.avgText;
        ctx.font = "7px 'JetBrains Mono', monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(`avg $${avg.toFixed(4)}`, W - padR, avgY - 2);

        // Bottom: tick count label
        ctx.fillStyle = COLORS.text;
        ctx.font = "7px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const tickLabels = [0, Math.floor(visibleData.length / 4), Math.floor(visibleData.length / 2), Math.floor(visibleData.length * 3 / 4), visibleData.length - 1];
        tickLabels.forEach((idx) => {
            if (idx >= visibleData.length) return;
            const d = visibleData[idx];
            const x = toX(idx);
            ctx.fillText(`h${d.hour}`, x, H - padB + 6);
        });

    }, [priceHistory, currentHour]);

    return (
        <div className="price-chart-wrap">
            <canvas ref={canvasRef} className="price-chart-canvas" />
        </div>
    );
}
