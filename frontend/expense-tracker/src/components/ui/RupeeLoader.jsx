import { useId } from "react"
import "../../styles/rupee-loader.css"

function Coin() {
  const gold = useId()
  return (
    <g>
      <defs>
        <linearGradient id={gold} x1="25%" y1="0%" x2="75%" y2="100%">
          <stop stopColor="#fff3a8" />
          <stop offset=".5" stopColor="#ffcf53" />
          <stop offset="1" stopColor="#ffad29" />
        </linearGradient>
      </defs>
      <circle cx="51" cy="44" r="26" fill="#e58b22" stroke="#ad5918" strokeWidth="2" />
      <path d="M27 35l5 1m-6 7h5m-4 8 5-1m-1 8 5-2m1 8 4-3" stroke="#ffca51" strokeWidth="2" />
      <circle cx="56" cy="43" r="26" fill={`url(#${gold})`} stroke="#c46a16" strokeWidth="2" />
      <circle cx="56" cy="43" r="21.5" fill="none" stroke="#fff3b4" strokeWidth="2.5" />
      <path d="M35 43a21 21 0 0 1 35-16" fill="none" stroke="#e89b2c" strokeWidth="2" />
      <path
        d="M47 30h19M47 37h19M51 30c14 0 14 14 0 14h-3l14 13"
        fill="none" stroke="var(--accent-hover)" strokeWidth="4.6"
        strokeLinecap="round" strokeLinejoin="round"
      />
    </g>
  )
}

function Stride({ far = false }) {
  return (
    <g className={far ? "rupee-stride rupee-far" : "rupee-stride"} stroke="#103b34" strokeLinejoin="round">
      <path d="M0 0v14" strokeWidth="6" strokeLinecap="round" />
      <g className="rupee-shin">
        <path d="M0 14v14" strokeWidth="6" strokeLinecap="round" />
        <g className="rupee-shoe" strokeWidth="2">
          <path d="M-6 34v-8q0-3 4-2l5-1 4 4q8 0 8 7Z" fill={far ? "#075949" : "#1fa77c"} />
          <path d="M-6 32h21q2 5-5 5H-4q-3 0-2-5Z" fill="#fffbea" />
          <path d="m4 25-3 3" stroke="#fffbea" strokeLinecap="round" />
        </g>
      </g>
    </g>
  )
}

export default function RupeeLoader({ inline = false }) {
  if (inline) {
    return (
      <svg className="rupee-coin" viewBox="23 14 61 61" aria-hidden="true">
        <Coin />
      </svg>
    )
  }

  return (
    <svg className="rupee-runner" viewBox="0 -2 100 98" aria-hidden="true">
      <ellipse className="rupee-shadow" cx="53" cy="91" rx="31" ry="3.5" fill="#075949" opacity=".16" />
      <path className="rupee-trail" d="M12 35h8M4 45h13m-4 10h7" stroke="#389e80" strokeWidth="3" strokeLinecap="round" />
      <g className="rupee-bob">
        <g transform="translate(53 56)">
          <Stride far />
          <Stride />
        </g>
        <g className="rupee-sprout">
          <path d="M52 21Q51 13 43 11m8 5 6-4" fill="none" stroke="#075949" strokeWidth="3" />
          <path d="M49 14Q34 17 31 6q16-3 18 8" fill="#138165" />
          <path d="M52 15Q52 3 67 6q-3 10-15 9" fill="#45ac64" />
        </g>
        <Coin />
        <path className="rupee-glint" d="M82 10q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11" fill="#f6ac1a" />
      </g>
    </svg>
  )
}
