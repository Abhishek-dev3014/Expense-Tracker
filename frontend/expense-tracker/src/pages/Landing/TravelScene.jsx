import { useId } from "react"
import { initialSavings, savingsTarget } from "./sampleFinance"

// Both views share one landscape. The compact view frames just the valley and balloon.
export default function TravelScene({ saved, compact = false }) {
  const id = useId()
  const remaining = (savingsTarget - saved) / (savingsTarget - initialSavings)
  const paint = name => `url(#${id}-${name})`

  return (
    <svg className="travel-scene" aria-hidden="true" viewBox={compact ? "222 0 138 132" : "0 0 360 132"}
      preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor="#ffe1b2" />
          <stop offset=".66" stopColor="#fff4d6" />
          <stop offset="1" stopColor="#ffb877" />
        </linearGradient>
        <linearGradient id={`${id}-light`}>
          <stop stopColor="#fffaf0" />
          <stop offset="1" stopColor="#fffaf0" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-silk`} cx=".3" cy=".22" r=".8">
          <stop stopColor="#ffb743" />
          <stop offset=".52" stopColor="#f86922" />
          <stop offset="1" stopColor="#ac3116" />
        </radialGradient>
        <linearGradient id={`${id}-stripe`} x2=".4" y2="1">
          <stop stopColor="#fffdf3" />
          <stop offset=".6" stopColor="#ffe7ac" />
          <stop offset="1" stopColor="#df8740" />
        </linearGradient>
        <path id={`${id}-pine`} d="M0 0l-3 10h1l-3 7h2l-4 8H7l-4-8h2l-3-7h1Z" />
      </defs>

      <rect width="360" height="132" fill={paint("sky")} />
      {!compact && <rect width="255" height="132" fill={paint("light")} />}
      <circle cx="242" cy="74" r="18" fill="#fffceb" />
      <g className="travel-clouds" fill="#fffdf1">
        <path d="M145 42q9-4 21-3 14-14 31-2l26 5ZM201 61q15-5 30-4 8-10 21 0l22 4Z" />
        <path d="M299 46q11-5 23-4 11-15 27-2l22 6ZM314 77l17-3q14-11 28-2l20 5Z" />
      </g>
      <path d="M0 104l48-9 27 6 40-9 20 6 37-16 34 8 33-12 17 5 16-2 33 11 30-19 25 6v53H0Z" fill="#f5b87a" />
      <path d="M0 95l23-6 52 19 59-8 37 6 33-14 25-5 32 9 32 5 24-9 14-1 29-13v54H0Z" fill="#cd7953" />
      <path d="M0 98q33-2 75 14l82 1q33-3 64-17 34 2 63 17 34-6 76-25v44H0Z" fill="#568c83" />
      <path d="M141 132l82-20 64-1 55 9 18 12Z" fill="#ffd98d" />
      <path d="M229 116h52l-21 2zm43 5 40-2-15 4z" fill="#fff5c9" />
      <g fill="#1d645c">
        <path d="M0 104q51 20 142 14l80-14 86 28H0Zm288 28 72-35v35Z" />
        <use href={`#${id}-pine`} x="231" y="88" />
        <use href={`#${id}-pine`} x="246" y="97" />
        <use href={`#${id}-pine`} x="337" y="93" />
        <use href={`#${id}-pine`} x="352" y="79" />
      </g>
      <path d="M0 114q87 27 212-1l60 19H0Zm313 18 47-21v21Z" fill="#0d463e" />
      <path d="M237 31q4-1 6 2 1-4 5-5m-17 12q3-1 5 1 1-3 4-4m79-16q4-1 6 2 1-4 5-5"
        stroke="#865239" strokeWidth="1.4" strokeLinecap="round" fill="none" />

      <g transform="translate(282 7)">
        <g className="travel-altitude" style={{ transform: `translate(${-8 * remaining}px, ${25 * remaining}px)` }}>
          <g className="travel-balloon">
            <path fill={paint("silk")} d="M-7 61C-11 53-29 44-29 27-29 11-17 0 0 0S29 11 29 27C29 44 11 53 7 61Z" />
            <path fill={paint("stripe")} d="M-5 61C-9 49-21 41-21 25Q-21 4-5 .3C-15 9-13 39-2 61Zm10 0C9 49 21 41 21 25Q21 4 5 .3C15 9 13 39 2 61Z" />
            <path d="M-7 61 7 61 5 65H-5Z" fill="#983c1e" />
            <path d="M-5 65l1 6h8l1-6M0 65v6" fill="none" stroke="#773b20" />
            <path d="M-5 70H5L4 77H-4Z" fill="#81411d" />
            <path d="M-5 70H1V76H-4Z" fill="#ce7029" />
            <path d="M-6 70H6" strokeWidth="2" stroke="#592e1f" />
            {saved === savingsTarget && (
              <path className="travel-stars" fill="#db6a13"
                d="M-39 6q0 8 7 9-7 0-7 8 0-8-7-8 7-1 7-9ZM40 25q0 7 6 8-6 0-6 7 0-7-6-7 6-1 6-8Z" />
            )}
          </g>
        </g>
      </g>
    </svg>
  )
}
