import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import EventCard from "../components/EventCard";
import { API_URL } from "../api";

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

export default MyEvents;
