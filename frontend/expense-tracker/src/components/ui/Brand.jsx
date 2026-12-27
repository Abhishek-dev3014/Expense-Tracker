import { Link } from "react-router-dom"
import { ChartNoAxesCombined } from "lucide-react"
const Brand = ({ to = "/dashboard" }) => (
  <Link to={to} className="brand" aria-label="FinTrack home">
    <span className="brand-mark">
      <ChartNoAxesCombined size={21} strokeWidth={2.4} />
    </span>
    fintrack<span className="brand-period">.</span>
  </Link>
)
export default Brand
