/**
 * NashEnergy landing page.
 * Academic-style splash with thesis, summary, whitepaper link, and simulator CTA.
 */
export default function Landing({ onEnterSimulator }) {
  return (
    <div className="landing">
      <div className="landing-inner">
        {/* Title */}
        <header className="landing-header">
          <h1 className="landing-title">nashenergy</h1>
          <p className="landing-tagline">decentralized energy markets as optimal grid balancers</p>
        </header>

        {/* Abstract */}
        <section className="landing-section">
          <h2>abstract</h2>
          <p>
            We present NashEnergy, a peer-to-peer energy marketplace protocol in which
            distributed energy resources (DERs) — residential solar, battery storage,
            and flexible loads — trade energy directly via a mechanism-design-informed
            matching engine with on-chain settlement. We argue that a well-designed
            marketplace, where self-interested agents bid truthfully under incentive-compatible
            pricing, functions as a superior grid balancer compared to centralized dispatch.
          </p>
          <p>
            The core insight is that local energy imbalances are information problems:
            each prosumer possesses private knowledge about their marginal cost of
            production and marginal utility of consumption. A marketplace elicits this
            information through price signals, achieving allocative efficiency that
            centralized systems cannot replicate without prohibitive communication overhead.
          </p>
        </section>

        {/* Thesis */}
        <section className="landing-section">
          <h2>thesis</h2>
          <p className="thesis-text">
            A decentralized energy marketplace, grounded in mechanism design and Nash
            equilibrium theory, is the optimal grid-balancing instrument for networks
            with high DER penetration. When agents are rational and the mechanism is
            incentive-compatible, the competitive equilibrium converges to the social
            welfare maximum — the market <em>is</em> the balancer.
          </p>
        </section>

        {/* Game Theory */}
        <section className="landing-section">
          <h2>game-theoretic foundations</h2>
          <p>
            Each grid participant is modeled as a strategic agent with a private valuation
            for energy. Sellers hold a reservation price (minimum acceptable $/kWh);
            buyers hold a willingness-to-pay (maximum $/kWh). Under a double auction
            mechanism with midpoint clearing:
          </p>
          <ul>
            <li>
              <strong>Nash equilibrium:</strong> No agent can improve their payoff by
              unilaterally deviating from truthful bidding when the clearing price is
              set at the midpoint of the marginal bid-ask spread.
            </li>
            <li>
              <strong>Individual rationality:</strong> Every matched participant trades
              at a price weakly better than their reservation value — participation is
              always non-negative expected utility.
            </li>
            <li>
              <strong>Allocative efficiency:</strong> The greedy surplus-maximizing
              matching prioritizes the highest-surplus pairs first, approximating the
              Walrasian equilibrium allocation.
            </li>
            <li>
              <strong>Budget balance:</strong> The mechanism is strongly budget-balanced —
              all payments flow directly between participants with no subsidies required.
            </li>
          </ul>
          <p>
            By the Myerson-Satterthwaite theorem, no mechanism can simultaneously achieve
            full efficiency, incentive compatibility, individual rationality, and budget
            balance. Our design sacrifices a small degree of efficiency (greedy vs. optimal
            matching) in exchange for the other three properties — a pragmatic trade-off
            for real-world deployment.
          </p>
        </section>

        {/* Key Results */}
        <section className="landing-section">
          <h2>key results</h2>
          <div className="results-grid">
            <div className="result">
              <span className="result-value">O(nm·log)</span>
              <span className="result-label">matching complexity</span>
            </div>
            <div className="result">
              <span className="result-value">100%</span>
              <span className="result-label">budget balanced</span>
            </div>
            <div className="result">
              <span className="result-value">on-chain</span>
              <span className="result-label">settlement finality</span>
            </div>
            <div className="result">
              <span className="result-value">5s</span>
              <span className="result-label">market clearing interval</span>
            </div>
          </div>
        </section>

        {/* CTAs */}
        <section className="landing-section landing-ctas">
          <a href="/whitepaper.md" target="_blank" rel="noopener noreferrer" className="btn landing-btn">
            read the whitepaper
          </a>
          <button className="btn accent landing-btn" onClick={onEnterSimulator}>
            run our simulator
          </button>
        </section>

        {/* Footer */}
        <footer className="landing-footer">
          <p>NashEnergy Research Group, 2026</p>
          <p className="landing-footnote">
            Built on Ethereum. Matched off-chain. Settled on-chain.
          </p>
        </footer>
      </div>
    </div>
  );
}
