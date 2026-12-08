import "./App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { useState } from "react";
import Navbar from "./components/Navbar";
import RegisterModal from "./components/RegisterModal";
import Home from "./pages/Home";
import EventDetails from "./pages/EventDetails";
import MyEvents from "./pages/MyEvents";

function getSavedUser() {
  try {
    const saved = localStorage.getItem("ignitia_user");
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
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
