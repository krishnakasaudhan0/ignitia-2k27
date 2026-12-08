import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { API_URL } from "../api";

function getParticipationType(event) {
  if (event.allow_solo && event.allow_team) return "Solo and Team";
  if (event.allow_team) return "Team only";
  return "Solo only";
}

function getTeamSizeText(event) {
  if (event.min_team_size === event.max_team_size) {
    return `${event.min_team_size} member${event.min_team_size > 1 ? "s" : ""}`;
  }
  return `${event.min_team_size} - ${event.max_team_size} members`;
}

async function cancelPendingPayment(transactionId) {
  try {
    await fetch(`${API_URL}/payment/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: transactionId })
    });
  } catch {
    // Ignore cleanup errors
  }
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

  function markRegistered() {
    setEvent((prev) => ({
      ...prev,
      is_registered: true,
      seats_left: Math.max(prev.seats_left - 1, 0)
    }));
  }

  async function verifyPayment(transactionId, response) {
    try {
      const verifyRes = await fetch(`${API_URL}/payment/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transaction_id: transactionId,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature
        })
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        throw new Error(verifyData.error || "Payment verification failed");
      }

      markRegistered();
      alert("Payment successful!");
    } catch (err) {
      setPayError(err.message);
    } finally {
      setPaying(false);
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
        markRegistered();
        alert("Registration successful!");
        setPaying(false);
        return;
      }

      if (!window.Razorpay) {
        await cancelPendingPayment(orderData.transaction_id);
        throw new Error("Razorpay checkout did not load. Please refresh.");
      }

      const rzp = new window.Razorpay({
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "IGNITIA",
        description: orderData.event_name,
        order_id: orderData.order_id,
        prefill: { name: user.roll_no },
        theme: { color: "#f5a623" },
        handler: (response) => verifyPayment(orderData.transaction_id, response),
        modal: {
          ondismiss: async () => {
            await cancelPendingPayment(orderData.transaction_id);
            setPaying(false);
          }
        }
      });

      rzp.on("payment.failed", async (response) => {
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
              <span className="detail-value">{getTeamSizeText(event)}</span>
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

export default EventDetails;
