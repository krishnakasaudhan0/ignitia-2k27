import { useState } from "react";

const API_URL = "http://localhost:3000/api";

function RegisterModal({ onClose, onSuccess }) {
  const [rollNo, setRollNo] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roll_no: rollNo,
          password: password
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Could not register");
      }

      onSuccess(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Student Registration</h2>
          <button className="close-btn" onClick={onClose}>
            ×
          </button>
        </div>

        <p className="modal-note">
          Only college students can register using their roll number and password.
        </p>

        <form onSubmit={handleSubmit} className="register-form">
          <label>
            Roll Number
            <input
              type="text"
              placeholder="e.g. 23CS101"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {error && <p className="error-text">{error}</p>}

          <button type="submit" className="submit-btn" disabled={submitting}>
            {submitting ? "Please wait..." : "Register"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default RegisterModal;
