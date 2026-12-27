import { ShoppingBag, TrendingUp } from "lucide-react"

export default function WalletIllustration() {
  return (
    <div className="wallet-scene" role="img" aria-label="A wallet with a sample balance of ₹48,250 and a ₹1,250 shopping expense.">
      <svg className="wallet-orbit" viewBox="0 0 600 500" fill="none" aria-hidden="true">
        <ellipse cx="305" cy="250" rx="303" ry="144" transform="rotate(-24 305 250)" stroke="currentColor" strokeWidth="1.6" strokeDasharray="6 9" strokeLinecap="round" />
        <path d="M85 277q4 22 22 24-19 4-22 23-4-20-21-23 17-2 21-24Z" fill="#8964ff" />
        <path d="M306 8q3 15 16 17-14 2-16 17-3-15-16-17 13-2 16-17Z" fill="#ff9e43" />
        <path d="M556 245q4 23 23 25-20 3-23 25-4-22-23-25 19-2 23-25Z" fill="#946eff" />
        <path d="M188 104l-15-15m8 30-20-5m41-19-4-19" stroke="#262037" strokeWidth="4.5" strokeLinecap="round" />
      </svg>
      <img className="wallet-body" src="/illustrations/wallet.webp" fetchPriority="high" alt="" />
      <img className="wallet-coin wallet-coin-left" src="/illustrations/rupee.webp" alt="" />
      <img className="wallet-coin wallet-coin-right" src="/illustrations/rupee.webp" alt="" />
      <div className="wallet-balance wallet-note">
        <span>Total balance</span>
        <strong>₹48,250</strong>
        <small><TrendingUp /> +12.5%</small>
        <svg viewBox="0 0 94 50" aria-hidden="true">
          <path d="M3 42q8-3 13-10t12-2 14-3 11-9 11 4 12-7T91 4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" pathLength="1" />
        </svg>
      </div>
      <div className="wallet-expense wallet-note">
        <span><ShoppingBag /></span>
        <div><strong>Shopping</strong><small>Just now</small></div>
        <strong>−₹1,250</strong>
      </div>
    </div>
  )
}
