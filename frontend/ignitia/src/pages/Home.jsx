import { useEffect, useState } from "react";
import EventCard from "../components/EventCard";
import { API_URL } from "../api";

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

export default Home;
