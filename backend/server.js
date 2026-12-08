
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const pool = require("./config/db");

require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${hash}`;
}

function checkPassword(password, storedHash) {
    const parts = storedHash.split(":");
    if (parts.length !== 2) return false;
    const [salt, originalHash] = parts;
    const hashBuffer = crypto.scryptSync(password, salt, 64);
    const originalBuffer = Buffer.from(originalHash, "hex");
    if (hashBuffer.length !== originalBuffer.length) return false;
    return crypto.timingSafeEqual(hashBuffer, originalBuffer);
}

// Create database tables
async function initializeDatabase() {
    try {
        const schemaPath = path.join(
            __dirname,
            "database",
            "schema.sql"
        );

        const schema = fs.readFileSync(schemaPath, "utf8");

        await pool.query(schema);

        console.log("Database schema created successfully!");
    } catch (error) {
        console.error("Database initialization failed:", error.message);
        process.exit(1);
    }
}

// Test database connection
app.get("/api/health", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW()");

        res.json({
            message: "Backend and PostgreSQL connected!",
            time: result.rows[0].now
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

const baseEventQuery = `
    SELECT
        e.event_id,
        e.event_name,
        e.description,
        e.allow_solo,
        e.allow_team,
        e.price,
        e.capacity,
        e.min_team_size,
        e.max_team_size,
        GREATEST(e.capacity - COUNT(r.registration_id), 0)::int AS seats_left
    FROM events e
    LEFT JOIN registrations r
        ON e.event_id = r.event_id
        AND r.status = 'CONFIRMED'
`;

// Get all events with remaining seats
app.get("/api/events", async (req, res) => {
    try {
        const result = await pool.query(
            `${baseEventQuery} GROUP BY e.event_id ORDER BY e.event_id ASC`
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Error fetching events:", error.message);
        res.status(500).json({ error: "Failed to fetch events" });
    }
});

// Get single event by id
app.get("/api/events/:id", async (req, res) => {
    const eventId = parseInt(req.params.id, 10);
    const userId = parseInt(req.query.user_id, 10);

    if (isNaN(eventId)) {
        return res.status(400).json({ error: "Invalid event ID" });
    }

    try {
        const result = await pool.query(
            `${baseEventQuery} WHERE e.event_id = $1 GROUP BY e.event_id`,
            [eventId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: "Event not found" });
        }

        const eventData = result.rows[0];
        eventData.is_registered = false;

        if (!isNaN(userId)) {
            const regCheck = await pool.query(
                `SELECT 1
                 FROM registrations r
                 LEFT JOIN registration_members rm
                    ON r.registration_id = rm.registration_id
                 WHERE r.event_id = $1
                   AND r.status = 'CONFIRMED'
                   AND (r.created_by = $2 OR rm.user_id = $2)
                 LIMIT 1`,
                [eventId, userId]
            );
            eventData.is_registered = regCheck.rows.length > 0;
        }

        res.json(eventData);
    } catch (error) {
        console.error("Error fetching event:", error.message);
        res.status(500).json({ error: "Failed to fetch event" });
    }
});

// Student registration using college roll number and password
app.post("/api/register", async (req, res) => {
    const rollNo = (req.body.roll_no || "").trim().toUpperCase();
    const password = req.body.password || "";

    if (!rollNo || !password) {
        return res.status(400).json({
            error: "Roll number and password are required"
        });
    }

    if (password.length < 4) {
        return res.status(400).json({
            error: "Password must be at least 4 characters"
        });
    }

    try {
        const existing = await pool.query(
            "SELECT user_id, roll_no, password_hash FROM users WHERE roll_no = $1",
            [rollNo]
        );

        if (existing.rows.length > 0) {
            const student = existing.rows[0];
            if (!checkPassword(password, student.password_hash)) {
                return res.status(401).json({
                    error: "Roll number already registered. Wrong password."
                });
            }

            return res.json({
                user_id: student.user_id,
                roll_no: student.roll_no
            });
        }

        const passwordHash = hashPassword(password);
        const inserted = await pool.query(
            "INSERT INTO users (roll_no, password_hash) VALUES ($1, $2) RETURNING user_id, roll_no",
            [rollNo, passwordHash]
        );

        res.status(201).json(inserted.rows[0]);
    } catch (error) {
        console.error("Student registration error:", error.message);
        res.status(500).json({ error: "Registration failed" });
    }
});

function getRazorpayKeys() {
    const keyId = process.env.RAZORPAY_KEY_ID || "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
    const isPlaceholder =
        !keyId ||
        !keySecret ||
        keyId === "rzp_test_your_key_id" ||
        keySecret === "your_razorpay_key_secret";

    return { keyId, keySecret, isReady: !isPlaceholder };
}

function verifyRazorpaySignature(orderId, paymentId, signature, secret) {
    const expected = crypto
        .createHmac("sha256", secret)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");

    const expectedBuf = Buffer.from(expected, "utf8");
    const actualBuf = Buffer.from(signature || "", "utf8");

    if (expectedBuf.length !== actualBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

async function markPaymentFailed(client, transactionId, registrationId) {
    await client.query(
        "UPDATE transactions SET payment_status = 'FAILED' WHERE transaction_id = $1",
        [transactionId]
    );
    await client.query(
        "UPDATE registrations SET status = 'CANCELLED' WHERE registration_id = $1",
        [registrationId]
    );
}

// Create a Razorpay order and pending registration
app.post("/api/payment/create-order", async (req, res) => {
    const eventId = parseInt(req.body.event_id, 10);
    const userId = parseInt(req.body.user_id, 10);
    const teamName = (req.body.team_name || "").trim();

    if (isNaN(eventId) || isNaN(userId)) {
        return res.status(400).json({ error: "Valid event and student ID required" });
    }

    try {
        const userRes = await pool.query(
            "SELECT user_id FROM users WHERE user_id = $1",
            [userId]
        );

        if (userRes.rows.length === 0) {
            return res.status(401).json({ error: "Please register with your roll number first" });
        }

        const eventRes = await pool.query(
            "SELECT * FROM events WHERE event_id = $1",
            [eventId]
        );

        if (eventRes.rows.length === 0) {
            return res.status(404).json({ error: "Event not found" });
        }

        const event = eventRes.rows[0];

        const alreadyRes = await pool.query(
            `SELECT r.registration_id
             FROM registrations r
             LEFT JOIN registration_members rm
                ON r.registration_id = rm.registration_id
             WHERE r.event_id = $1
               AND r.status = 'CONFIRMED'
               AND (r.created_by = $2 OR rm.user_id = $2)
             LIMIT 1`,
            [eventId, userId]
        );

        if (alreadyRes.rows.length > 0) {
            return res.status(400).json({ error: "You are already registered for this event" });
        }

        const countRes = await pool.query(
            "SELECT COUNT(*)::int AS taken FROM registrations WHERE event_id = $1 AND status = 'CONFIRMED'",
            [eventId]
        );

        if (countRes.rows[0].taken >= event.capacity) {
            return res.status(400).json({ error: "No seats left for this event" });
        }

        if (!event.allow_solo && !teamName) {
            return res.status(400).json({ error: "Please enter a team name" });
        }

        const amountPaise = Math.round(Number(event.price) * 100);

        if (amountPaise === 0) {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                const regRes = await client.query(
                    `INSERT INTO registrations (event_id, team_name, created_by, status)
                     VALUES ($1, $2, $3, 'CONFIRMED')
                     RETURNING registration_id`,
                    [eventId, teamName || null, userId]
                );
                const registrationId = regRes.rows[0].registration_id;
                await client.query(
                    "INSERT INTO registration_members (registration_id, user_id) VALUES ($1, $2)",
                    [registrationId, userId]
                );
                await client.query(
                    `INSERT INTO transactions (registration_id, amount, payment_id, payment_status)
                     VALUES ($1, 0, $2, 'SUCCESS')`,
                    [registrationId, `FREE_${Date.now()}_${registrationId}`]
                );
                await client.query("COMMIT");
                return res.status(201).json({ free: true, registration_id: registrationId });
            } catch (err) {
                await client.query("ROLLBACK");
                throw err;
            } finally {
                client.release();
            }
        }

        const { keyId, keySecret, isReady } = getRazorpayKeys();
        if (!isReady) {
            return res.status(500).json({
                error: "Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env first"
            });
        }

        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
        const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: {
                Authorization: `Basic ${authHeader}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                amount: amountPaise,
                currency: "INR",
                receipt: `rcpt_${eventId}_${userId}_${Date.now()}`
            })
        });

        const order = await orderRes.json();

        if (!orderRes.ok) {
            const msg = order.error?.description || "Could not create Razorpay order";
            return res.status(502).json({ error: msg });
        }

        const client = await pool.connect();
        try {
            await client.query("BEGIN");

            const regRes = await client.query(
                `INSERT INTO registrations (event_id, team_name, created_by, status)
                 VALUES ($1, $2, $3, 'PENDING')
                 RETURNING registration_id`,
                [eventId, teamName || null, userId]
            );

            const registrationId = regRes.rows[0].registration_id;

            await client.query(
                "INSERT INTO registration_members (registration_id, user_id) VALUES ($1, $2)",
                [registrationId, userId]
            );

            const txRes = await client.query(
                `INSERT INTO transactions (registration_id, amount, payment_id, payment_status)
                 VALUES ($1, $2, $3, 'PENDING')
                 RETURNING transaction_id`,
                [registrationId, event.price, order.id]
            );

            await client.query("COMMIT");

            res.status(201).json({
                key_id: keyId,
                order_id: order.id,
                amount: order.amount,
                currency: order.currency,
                transaction_id: txRes.rows[0].transaction_id,
                registration_id: registrationId,
                event_name: event.event_name
            });
        } catch (err) {
            await client.query("ROLLBACK");
            throw err;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error("Create order error:", error.message);
        res.status(500).json({ error: "Could not start payment" });
    }
});

// Verify Razorpay payment signature and confirm registration
app.post("/api/payment/verify", async (req, res) => {
    const transactionId = parseInt(req.body.transaction_id, 10);
    const orderId = req.body.razorpay_order_id || "";
    const paymentId = req.body.razorpay_payment_id || "";
    const signature = req.body.razorpay_signature || "";

    if (isNaN(transactionId) || !orderId || !paymentId || !signature) {
        return res.status(400).json({ error: "Missing payment verification details" });
    }

    const { keySecret, isReady } = getRazorpayKeys();
    if (!isReady) {
        return res.status(500).json({ error: "Razorpay keys not configured" });
    }

    if (!verifyRazorpaySignature(orderId, paymentId, signature, keySecret)) {
        return res.status(400).json({ error: "Invalid payment signature" });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const txRes = await client.query(
            `SELECT t.transaction_id, t.registration_id, t.payment_status, r.event_id
             FROM transactions t
             JOIN registrations r ON t.registration_id = r.registration_id
             WHERE t.transaction_id = $1
             FOR UPDATE`,
            [transactionId]
        );

        if (txRes.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ error: "Transaction not found" });
        }

        const tx = txRes.rows[0];

        if (tx.payment_status !== "PENDING") {
            await client.query("ROLLBACK");
            return res.status(400).json({ error: "Transaction already processed" });
        }

        const eventRes = await client.query(
            "SELECT capacity FROM events WHERE event_id = $1 FOR UPDATE",
            [tx.event_id]
        );

        const countRes = await client.query(
            "SELECT COUNT(*)::int AS taken FROM registrations WHERE event_id = $1 AND status = 'CONFIRMED'",
            [tx.event_id]
        );

        if (countRes.rows[0].taken >= eventRes.rows[0].capacity) {
            await markPaymentFailed(client, transactionId, tx.registration_id);
            await client.query("COMMIT");
            return res.status(400).json({ error: "No seats left for this event" });
        }

        await client.query(
            "UPDATE transactions SET payment_id = $1, payment_status = 'SUCCESS' WHERE transaction_id = $2",
            [paymentId, transactionId]
        );
        await client.query(
            "UPDATE registrations SET status = 'CONFIRMED' WHERE registration_id = $1",
            [tx.registration_id]
        );

        await client.query("COMMIT");
        res.json({ message: "Payment successful!" });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Verify payment error:", error.message);
        res.status(500).json({ error: "Could not verify payment" });
    } finally {
        client.release();
    }
});

// Mark pending payment as failed if checkout is closed or fails
app.post("/api/payment/cancel", async (req, res) => {
    const transactionId = parseInt(req.body.transaction_id, 10);

    if (isNaN(transactionId)) {
        return res.status(400).json({ error: "Invalid transaction ID" });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const txRes = await client.query(
            "SELECT transaction_id, registration_id, payment_status FROM transactions WHERE transaction_id = $1 FOR UPDATE",
            [transactionId]
        );

        if (txRes.rows.length > 0 && txRes.rows[0].payment_status === "PENDING") {
            await markPaymentFailed(client, transactionId, txRes.rows[0].registration_id);
        }

        await client.query("COMMIT");
        res.json({ message: "Payment cancelled" });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Cancel payment error:", error.message);
        res.status(500).json({ error: "Could not cancel payment" });
    } finally {
        client.release();
    }
});

// Get all events a student has registered for
app.get("/api/my-events/:userId", async (req, res) => {
    const userId = parseInt(req.params.userId, 10);

    if (isNaN(userId)) {
        return res.status(400).json({ error: "Invalid user ID" });
    }

    try {
        const result = await pool.query(
            `SELECT DISTINCT ON (e.event_id)
                e.event_id,
                e.event_name,
                e.description,
                e.price,
                e.capacity,
                e.allow_solo,
                e.allow_team,
                e.min_team_size,
                e.max_team_size,
                r.registration_id,
                r.team_name,
                r.status,
                r.created_at,
                GREATEST(
                    e.capacity - (
                        SELECT COUNT(*)::int
                        FROM registrations r2
                        WHERE r2.event_id = e.event_id AND r2.status = 'CONFIRMED'
                    ),
                    0
                ) AS seats_left
            FROM registrations r
            JOIN events e ON r.event_id = e.event_id
            LEFT JOIN registration_members rm ON r.registration_id = rm.registration_id
            WHERE r.status = 'CONFIRMED'
              AND (r.created_by = $1 OR rm.user_id = $1)
            ORDER BY e.event_id ASC, r.created_at DESC`,
            [userId]
        );

        res.json(result.rows);
    } catch (error) {
        console.error("Error fetching user events:", error.message);
        res.status(500).json({ error: "Failed to fetch registered events" });
    }
});

async function startServer() {
    await initializeDatabase();

    app.listen(process.env.PORT || 3000, () => {
        console.log("Server running on port 3000");
    });
}

startServer();
