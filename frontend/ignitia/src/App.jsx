import "./App.css";
import { BrowserRouter, Routes, Route, Link, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import EventCard from "./components/EventCard";
import Navbar from "./components/Navbar";
import RegisterModal from "./components/RegisterModal";

const API_URL = "http://localhost:3000/api";

function getSavedUser() {
  try {
    const saved = localStorage.getItem("ignitia_user");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function Home() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadEvents() {
      try {
        const res = await fetch(`${API_URL}/events`);
        if (!res.ok) {
          throw new Error("Could not load events");
        }
        const data = await res.json();
        setEvents(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadEvents();
  }, []);

  return (
    <div className="home-page">
      <header className="hero">
        <h1>IGNITIA</h1>
        <p className="tagline">
          Ignite Your Passion. Unleash Your Potential.
        </p>

        <p className="hero-description">
          Experience the excitement, creativity and competition
          at our college fest.
        </p>

        <a href="#events" className="explore-btn">
          Explore Events
        </a>
      </header>

      <main className="events-section" id="events">
        <h2>Explore Events</h2>
        <p className="section-description">
          Choose your event and be a part of IGNITIA.
        </p>

        {loading && <p>Loading events...</p>}
        {error && <p className="error-text">{error}</p>}

        {!loading && !error && events.length === 0 && (
          <p>No events found.</p>
        )}

        {!loading && !error && events.length > 0 && (
          <div className="events-list">
            {events.map((event) => (
              <EventCard key={event.event_id} event={event} />
            ))}
          </div>
        )}
      </main>

      <footer className="footer">
        <p>© 2026 IGNITIA. All rights reserved.</p>
      </footer>
    </div>
  );
}

function getParticipationType(event) {
  if (event.allow_solo && event.allow_team) return "Solo and Team";
  if (event.allow_team) return "Team only";
  return "Solo only";
}

function EventDetails({ user, onOpenRegister }) {
  const { id } = useParams();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [teamName, setTeamName] = useState("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  useEffect(() => {
    async function loadEvent() {
      setLoading(true);
      setError("");

      try {
        const url = user
          ? `${API_URL}/events/${id}?user_id=${user.user_id}`
          : `${API_URL}/events/${id}`;
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error("Event not found");
        }
        const data = await res.json();
        setEvent(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadEvent();
  }, [id, user]);

  async function cancelPendingPayment(transactionId) {
    try {
      await fetch(`${API_URL}/payment/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transaction_id: transactionId })
      });
    } catch {
      // Ignore cleanup network errors
    }
  }

  async function handlePay() {
    if (!user) {
      onOpenRegister();
      return;
    }

    setPayError("");
    setPaying(true);

    try {
      const res = await fetch(`${API_URL}/payment/create-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: id,
          user_id: user.user_id,
          team_name: teamName
        })
      });

      const orderData = await res.json();

      if (!res.ok) {
        throw new Error(orderData.error || "Could not start payment");
      }

      if (orderData.free) {
        setEvent((prev) => ({
          ...prev,
          is_registered: true,
          seats_left: Math.max(prev.seats_left - 1, 0)
        }));
        alert("Registration successful!");
        setPaying(false);
        return;
      }

      if (!window.Razorpay) {
        await cancelPendingPayment(orderData.transaction_id);
        throw new Error("Razorpay checkout did not load. Please refresh.");
      }

      const options = {
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "IGNITIA",
        description: orderData.event_name,
        order_id: orderData.order_id,
        prefill: {
          name: user.roll_no
        },
        theme: {
          color: "#f5a623"
        },
        handler: async function (response) {
          try {
            const verifyRes = await fetch(`${API_URL}/payment/verify`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                transaction_id: orderData.transaction_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              })
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(verifyData.error || "Payment verification failed");
            }

            setEvent((prev) => ({
              ...prev,
              is_registered: true,
              seats_left: Math.max(prev.seats_left - 1, 0)
            }));
            alert("Payment successful!");
          } catch (err) {
            setPayError(err.message);
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: async function () {
            await cancelPendingPayment(orderData.transaction_id);
            setPaying(false);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", async function (response) {
        await cancelPendingPayment(orderData.transaction_id);
        setPayError(response.error?.description || "Payment failed");
        setPaying(false);
      });

      rzp.open();
    } catch (err) {
      setPayError(err.message);
      setPaying(false);
    }
  }

  return (
    <div className="event-details-page">
      <Link to="/" className="back-btn">
        ← Back to Events
      </Link>

      {loading && <p>Loading event details...</p>}
      {error && <p className="error-text">{error}</p>}

      {!loading && !error && event && (
        <div className="event-details-box">
          <h1>{event.event_name}</h1>
          <p className="event-description">
            {event.description || "No description available."}
          </p>

          <div className="event-details-grid">
            <div className="detail-item">
              <span className="detail-label">Price</span>
              <span className="detail-value">₹{event.price}</span>
            </div>

            <div className="detail-item">
              <span className="detail-label">Seats Left</span>
              <span className="detail-value">
                {event.seats_left} / {event.capacity}
              </span>
            </div>

            <div className="detail-item">
              <span className="detail-label">Participation</span>
              <span className="detail-value">{getParticipationType(event)}</span>
            </div>

            <div className="detail-item">
              <span className="detail-label">Team Size</span>
              <span className="detail-value">
                {event.min_team_size === event.max_team_size
                  ? `${event.min_team_size} member${event.min_team_size > 1 ? "s" : ""}`
                  : `${event.min_team_size} - ${event.max_team_size} members`}
              </span>
            </div>
          </div>

          {!event.is_registered && event.allow_team && (
            <div className="team-input-box">
              <label>
                Team Name {event.allow_solo ? "(optional for solo)" : "(required)"}
                <input
                  type="text"
                  placeholder="Enter your team name"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                />
              </label>
            </div>
          )}

          {payError && <p className="error-text">{payError}</p>}

          {event.is_registered ? (
            <button className="pay-btn registered-btn" disabled>
              Already Registered
            </button>
          ) : (
            <button
              className="pay-btn"
              onClick={handlePay}
              disabled={paying || event.seats_left === 0}
            >
              {event.seats_left === 0
                ? "Event Full"
                : paying
                  ? "Processing..."
                  : `Pay ₹${event.price}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MyEvents({ user, onOpenRegister }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) {
      return;
    }

    async function loadMyEvents() {
      setLoading(true);
      setError("");

      try {
        const res = await fetch(`${API_URL}/my-events/${user.user_id}`);
        if (!res.ok) {
          throw new Error("Could not load your events");
        }
        const data = await res.json();
        setEvents(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadMyEvents();
  }, [user]);

  return (
    <div className="my-events-page">
      <h1>My Events</h1>

      {!user ? (
        <div className="empty-state">
          <p>Please register with your college roll number to view your events.</p>
          <button className="pay-btn" onClick={onOpenRegister}>
            Register Now
          </button>
        </div>
      ) : (
        <>
          <p className="my-events-sub">
            Registered events for Roll No: <strong>{user.roll_no}</strong>
          </p>

          {loading && <p>Loading your events...</p>}
          {error && <p className="error-text">{error}</p>}

          {!loading && !error && events.length === 0 && (
            <div className="empty-state">
              <p>You have not registered for any events yet.</p>
              <Link to="/" className="explore-btn">
                Explore Events
              </Link>
            </div>
          )}

          {!loading && !error && events.length > 0 && (
            <div className="events-list">
              {events.map((event) => (
                <div key={event.registration_id} className="my-event-wrap">
                  <EventCard event={event} />
                  {event.team_name && (
                    <p className="team-tag">Team: {event.team_name}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function App() {
  const [user, setUser] = useState(getSavedUser);
  const [showRegister, setShowRegister] = useState(false);

  function handleRegisterSuccess(student) {
    localStorage.setItem("ignitia_user", JSON.stringify(student));
    setUser(student);
    setShowRegister(false);
  }

  function handleLogout() {
    localStorage.removeItem("ignitia_user");
    setUser(null);
  }

  return (
    <BrowserRouter>
      <Navbar
        user={user}
        onOpenRegister={() => setShowRegister(true)}
        onLogout={handleLogout}
      />

      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/event/:id"
          element={
            <EventDetails
              user={user}
              onOpenRegister={() => setShowRegister(true)}
            />
          }
        />
        <Route
          path="/my-events"
          element={
            <MyEvents
              user={user}
              onOpenRegister={() => setShowRegister(true)}
            />
          }
        />
      </Routes>

      {showRegister && (
        <RegisterModal
          onClose={() => setShowRegister(false)}
          onSuccess={handleRegisterSuccess}
        />
      )}
    </BrowserRouter>
  );
}

export default App;
