import { Link } from "react-router-dom"

const Brand = ({ to = "/dashboard" }) => (
  <Link to={to} className="brand" aria-label="FinTrack home">
    <img src="/favicon.svg" className="brand-mark" width="36" height="36" alt="" />
    FinTrack
  </Link>
)

export default Brand
