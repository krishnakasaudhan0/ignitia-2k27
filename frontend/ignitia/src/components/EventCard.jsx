import { Link, useNavigate } from "react-router-dom";

function EventCard({ event }) {
  const navigate = useNavigate();

  function openEventPage() {
    navigate(`/event/${event.event_id}`);
  }

  return (
    <div className="event-card" onClick={openEventPage}>
      <div className="event-info">
        <h3>{event.event_name}</h3>
        <div className="event-meta">
          <span>₹{event.price}</span>
          <span>{event.seats_left} seats left</span>
        </div>
      </div>

      <Link
        to={`/event/${event.event_id}`}
        className="view-btn"
        onClick={(e) => e.stopPropagation()}
      >
        View Event
      </Link>
    </div>
  );
}

export default EventCard;
