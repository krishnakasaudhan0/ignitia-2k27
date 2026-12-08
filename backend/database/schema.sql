
CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    roll_no VARCHAR(30) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    event_id SERIAL PRIMARY KEY,
    event_name VARCHAR(100) NOT NULL,
    description TEXT,

    allow_solo BOOLEAN DEFAULT FALSE,
    allow_team BOOLEAN DEFAULT FALSE,

    price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    capacity INTEGER NOT NULL CHECK (capacity > 0),

    min_team_size INTEGER DEFAULT 1 CHECK (min_team_size > 0),
    max_team_size INTEGER DEFAULT 1,

    CHECK (allow_solo OR allow_team),
    CHECK (max_team_size >= min_team_size)
);

CREATE TABLE IF NOT EXISTS registrations (
    registration_id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(event_id),
    team_name VARCHAR(100),
    created_by INTEGER NOT NULL REFERENCES users(user_id),

    status VARCHAR(20) DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED')),

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registration_members (
    registration_id INTEGER REFERENCES registrations(registration_id)
        ON DELETE CASCADE,

    user_id INTEGER REFERENCES users(user_id),

    PRIMARY KEY (registration_id, user_id)
);

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id SERIAL PRIMARY KEY,

    registration_id INTEGER NOT NULL
        REFERENCES registrations(registration_id),

    amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0),

    payment_id VARCHAR(255) UNIQUE,

    payment_status VARCHAR(20) DEFAULT 'PENDING'
    CHECK (payment_status IN ('PENDING', 'SUCCESS', 'FAILED')),

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
