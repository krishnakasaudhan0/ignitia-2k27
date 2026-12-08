import { Link, useLocation } from "react-router-dom";

function Navbar({ user, onOpenRegister, onLogout }) {
  const location = useLocation();

  return (
    <nav className="top-nav">
      <div className="nav-left">
        {user ? (
          <div className="student-info">
            <span className="roll-badge">{user.roll_no}</span>
            <button className="logout-btn" onClick={onLogout}>
              Logout
            </button>
          </div>
        ) : (
          <button className="register-btn" onClick={onOpenRegister}>
            Register
          </button>
        )}
      </div>

      <div className="nav-tabs">
        <Link
          to="/"
          className={`nav-tab ${location.pathname === "/" ? "active" : ""}`}
        >
          Events
        </Link>
        <Link
          to="/my-events"
          className={`nav-tab ${location.pathname === "/my-events" ? "active" : ""}`}
        >
          My Events
        </Link>
      </div>
    </nav>
  );
}

export default Navbar;
