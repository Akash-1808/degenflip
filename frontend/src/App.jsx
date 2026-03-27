import { useState, useEffect, useRef } from 'react'
import { connectWallet, flip, getStats, getBankBalance, xlm, short, payout, CONTRACT_ID } from './lib/stellar'

// ── Coin component ─────────────────────────────────────────────────────────
function Coin({ flipping, result, choice }) {
  const showResult = !flipping && result !== null
  const won = result === 'win'

  return (
    <div className={`coin-wrap ${flipping ? 'coin-flip' : ''} ${showResult ? (won ? 'coin-win' : 'coin-lose') : ''}`}>
      <div className="coin">
        <div className="coin-face coin-heads">
          <div className="cf-inner">
            <div className="cf-symbol">H</div>
            <div className="cf-label">HEADS</div>
          </div>
        </div>
        <div className="coin-face coin-tails">
          <div className="cf-inner">
            <div className="cf-symbol">T</div>
            <div className="cf-label">TAILS</div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Result banner ──────────────────────────────────────────────────────────
function ResultBanner({ result, bet, hash }) {
  if (!result) return null
  const won = result === 'win'
  const payoutAmt = payout(parseFloat(bet || 1))
  return (
    <div className={`result-banner ${won ? 'rb-win' : 'rb-lose'}`}>
      <div className="rb-title">{won ? '💰 YOU WIN!' : '💀 YOU LOSE'}</div>
      <div className="rb-amount">
        {won ? `+${payoutAmt} XLM` : `-${bet} XLM`}
      </div>
      {hash && (
        <a className="rb-tx"
          href={`https://stellar.expert/explorer/testnet/tx/${hash}`}
          target="_blank" rel="noreferrer">
          verify on-chain ↗
        </a>
      )}
    </div>
  )
}

// ── Bet presets ────────────────────────────────────────────────────────────
const BETS = ['0.1', '0.5', '1', '2', '5', '10']

// ── Main ───────────────────────────────────────────────────────────────────
export default function App() {
  const [wallet,   setWallet]   = useState(null)
  const [choice,   setChoice]   = useState('Heads')
  const [betAmt,   setBetAmt]   = useState('1')
  const [flipping, setFlipping] = useState(false)
  const [result,   setResult]   = useState(null)   // 'win' | 'lose' | null
  const [lastHash, setLastHash] = useState(null)
  const [stats,    setStats]    = useState([0n,0n,0n,0n])
  const [bankBal,  setBankBal]  = useState(0)
  const [toast,    setToast]    = useState(null)
  const [history,  setHistory]  = useState([])    // local session history

  const loadStats = async () => {
    const [s, b] = await Promise.all([getStats(), getBankBalance()])
    setStats(s)
    setBankBal(b)
  }

  useEffect(() => { loadStats() }, [])

  const handleConnect = async () => {
    try { setWallet(await connectWallet()) }
    catch (e) { showToast(false, e.message) }
  }

  const showToast = (ok, msg) => {
    setToast({ ok, msg })
    setTimeout(() => setToast(null), 5000)
  }

  const handleFlip = async () => {
    if (!wallet || flipping) return
    setFlipping(true)
    setResult(null)

    try {
      const hash = await flip(wallet, choice, parseFloat(betAmt))
      setLastHash(hash)

      // Determine result by looking at transaction events
      // We poll the tx and read the return value
      let won = null
      for (let i = 0; i < 15; i++) {
        try {
          const r = await fetch(
            (import.meta.env.VITE_SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org').trim(),
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                jsonrpc: '2.0', id: 1, method: 'getTransaction',
                params: { hash }
              })
            }
          ).then(r => r.json())

          if (r.result?.status === 'SUCCESS') {
            // returnValue is a ScVal enum — Win=0, Lose=1
            const retVal = r.result?.returnValue
            if (retVal) {
              const native = retVal?.type === 'enum'
                ? retVal?.value?.name
                : JSON.stringify(retVal)
              won = native?.includes('Win') || native?.includes('win') || native === '0'
            }
            break
          }
        } catch {}
        await new Promise(r => setTimeout(r, 1500))
      }

      const flipResult = won === true ? 'win' : won === false ? 'lose' : 'lose'
      setResult(flipResult)

      // Add to history
      setHistory(h => [{
        choice, bet: betAmt, won: flipResult === 'win',
        hash, time: new Date().toLocaleTimeString()
      }, ...h].slice(0, 10))

      loadStats()
    } catch (e) {
      showToast(false, e.message)
      setFlipping(false)
      return
    }

    setFlipping(false)
  }

  const payoutXlm = payout(parseFloat(betAmt || 0))
  const flips  = Number(stats[0])
  const wins   = Number(stats[1])
  const wagered = Number(stats[2])
  const winRate = flips > 0 ? ((wins / flips) * 100).toFixed(1) : '—'

  return (
    <div className="app">
      <div className="bg-noise" aria-hidden />

      {/* ── Header ── */}
      <header className="header">
        <div className="brand">
          <span className="brand-emoji">🎰</span>
          <div>
            <div className="brand-name">DEGEN<span className="brand-flip">FLIP</span></div>
            <div className="brand-sub">STELLAR · SOROBAN · 2% HOUSE EDGE</div>
          </div>
        </div>
        <div className="header-right">
          <div className="bank-badge">
            <span className="bb-label">BANK</span>
            <span className="bb-val">{xlm(bankBal)} XLM</span>
          </div>
          {wallet
            ? <div className="wallet-pill"><span className="wdot"/>{short(wallet)}</div>
            : <button className="btn-connect" onClick={handleConnect}>CONNECT</button>
          }
        </div>
      </header>

      {/* ── Toast ── */}
      {toast && (
        <div className={`toast ${toast.ok ? 'toast-ok' : 'toast-err'}`}>
          {toast.msg}
        </div>
      )}

      <main className="main">
        <div className="game-layout">
          {/* ── Game panel ── */}
          <div className="game-panel">
            {/* Coin */}
            <Coin flipping={flipping} result={result} choice={choice} />

            {/* Result */}
            <ResultBanner result={result} bet={betAmt} hash={lastHash} />

            {/* Side chooser */}
            <div className="side-chooser">
              {['Heads', 'Tails'].map(s => (
                <button key={s}
                  className={`side-btn ${choice === s ? 'side-active' : ''}`}
                  onClick={() => { if (!flipping) { setChoice(s); setResult(null) } }}
                  disabled={flipping}>
                  <span className="side-emoji">{s === 'Heads' ? '🟡' : '⚪'}</span>
                  {s.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Bet selector */}
            <div className="bet-section">
              <div className="bet-label">BET AMOUNT</div>
              <div className="bet-presets">
                {BETS.map(b => (
                  <button key={b}
                    className={`bet-btn ${betAmt === b ? 'bet-active' : ''}`}
                    onClick={() => { if (!flipping) { setBetAmt(b); setResult(null) } }}
                    disabled={flipping}>
                    {b}
                  </button>
                ))}
              </div>
              <div className="bet-custom-row">
                <input type="number" min="0.1" max="10" step="0.1"
                  value={betAmt}
                  onChange={e => { setBetAmt(e.target.value); setResult(null) }}
                  className="bet-custom" disabled={flipping} />
                <span className="bet-unit">XLM</span>
              </div>
              <div className="bet-payout-preview">
                Win → <strong>{payoutXlm} XLM</strong> · Lose → <strong>-{betAmt} XLM</strong>
              </div>
            </div>

            {/* Flip button */}
            <button
              className={`btn-flip ${flipping ? 'btn-flipping' : ''} ${result === 'win' ? 'btn-won' : result === 'lose' ? 'btn-lost' : ''}`}
              disabled={!wallet || flipping}
              onClick={handleFlip}
            >
              {!wallet
                ? <span onClick={(e) => { e.preventDefault(); handleConnect() }}>CONNECT TO PLAY</span>
                : flipping
                  ? <span className="flip-spin">🪙 FLIPPING…</span>
                  : `FLIP ${choice.toUpperCase()} — ${betAmt} XLM`
              }
            </button>

            {!wallet && (
              <button className="btn-connect-big" onClick={handleConnect}>
                Connect Freighter Wallet
              </button>
            )}
          </div>

          {/* ── Side panel ── */}
          <div className="side-panel">
            {/* Stats */}
            <div className="stats-card">
              <div className="sc-title">ALL-TIME STATS</div>
              <div className="sc-grid">
                <div className="sc-item"><span className="sci-n">{flips}</span><span className="sci-l">FLIPS</span></div>
                <div className="sc-item"><span className="sci-n">{wins}</span><span className="sci-l">WINS</span></div>
                <div className="sc-item"><span className="sci-n">{winRate}%</span><span className="sci-l">WIN RATE</span></div>
                <div className="sc-item"><span className="sci-n">{xlm(wagered)}</span><span className="sci-l">XLM BET</span></div>
              </div>
            </div>

            {/* Session history */}
            {history.length > 0 && (
              <div className="history-card">
                <div className="hc-title">THIS SESSION</div>
                <div className="hc-list">
                  {history.map((h, i) => (
                    <div key={i} className={`hc-item ${h.won ? 'hi-win' : 'hi-lose'}`}>
                      <span className="hi-side">{h.choice === 'Heads' ? '🟡' : '⚪'}</span>
                      <span className="hi-bet">{h.bet} XLM</span>
                      <span className="hi-result">{h.won ? '+' : '-'}{h.won ? payout(parseFloat(h.bet)) : h.bet} XLM</span>
                      <a className="hi-tx"
                        href={`https://stellar.expert/explorer/testnet/tx/${h.hash}`}
                        target="_blank" rel="noreferrer">↗</a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Provably fair explainer */}
            <div className="fair-card">
              <div className="fc-title">PROVABLY FAIR</div>
              <p className="fc-text">
                Entropy: <code>ledger_timestamp XOR (flip_count × ledger_sequence)</code>.
                Result determined on-chain — no server, no tricks.
                2% house edge. Verify every flip on Stellar Explorer.
              </p>
              <a className="fc-link"
                href={`https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`}
                target="_blank" rel="noreferrer">
                View Contract ↗
              </a>
            </div>
          </div>
        </div>
      </main>

      <footer className="footer">
        <span>DegenFlip · Stellar Testnet · Soroban · 2% House Edge</span>
        <span>Not financial advice. Gamble responsibly.</span>
      </footer>
    </div>
  )
}
