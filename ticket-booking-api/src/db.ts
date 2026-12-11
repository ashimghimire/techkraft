import bcrypt from "bcryptjs";
import { Pool } from "pg";

const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST,
        port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
        database: process.env.PGDATABASE,
        user: process.env.PGUSER,
        password: process.env.PGPASSWORD,
      }
);

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

export async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer'
        CHECK (role IN ('customer', 'admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS events (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL,
      starts_at TIMESTAMPTZ NOT NULL,
      price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS event_seat_sections (
      event_id BIGINT NOT NULL
        REFERENCES events(id) ON DELETE CASCADE,
      section_name TEXT NOT NULL
        CHECK (section_name IN ('VIP', 'Front Row', 'General')),
      section_order SMALLINT NOT NULL
        CHECK (section_order BETWEEN 1 AND 3),
      capacity INTEGER NOT NULL CHECK (capacity >= 0),
      price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
      PRIMARY KEY (event_id, section_name),
      UNIQUE (event_id, section_order)
    );

    INSERT INTO event_seat_sections (
      event_id, section_name, section_order, capacity, price
    )
    SELECT id, 'General', 3, capacity, price
    FROM events
    ON CONFLICT (event_id, section_name) DO NOTHING;

    CREATE TABLE IF NOT EXISTS bookings (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
      event_id BIGINT NOT NULL
        REFERENCES events(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'confirmed'
        CHECK (status IN ('confirmed', 'cancelled')),
      total_price NUMERIC(10,2) NOT NULL
        CHECK (total_price >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id BIGSERIAL PRIMARY KEY,
      booking_id BIGINT REFERENCES bookings(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      date DATE NOT NULL,
      time TIME NOT NULL,
      status TEXT NOT NULL,
      status_style TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE
    );

    ALTER TABLE tickets
      ADD COLUMN IF NOT EXISTS booking_id BIGINT REFERENCES bookings(id) ON DELETE CASCADE;

    CREATE UNIQUE INDEX IF NOT EXISTS tickets_booking_id_idx
      ON tickets(booking_id)
      WHERE booking_id IS NOT NULL;

    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS event_id BIGINT REFERENCES events(id) ON DELETE RESTRICT;

    CREATE TABLE IF NOT EXISTS booking_seats (
      booking_id BIGINT NOT NULL
        REFERENCES bookings(id) ON DELETE CASCADE,
      event_id BIGINT REFERENCES events(id) ON DELETE RESTRICT,
      seat_number INTEGER NOT NULL
        CHECK (seat_number > 0),
      PRIMARY KEY (booking_id, seat_number)
    );

    ALTER TABLE booking_seats
      ADD COLUMN IF NOT EXISTS section_name TEXT;

    ALTER TABLE booking_seats
      ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10, 2);

    UPDATE booking_seats bs
    SET section_name = 'General',
        unit_price = e.price
    FROM bookings b
    JOIN events e ON e.id = b.event_id
    WHERE bs.booking_id = b.id
      AND (bs.section_name IS NULL OR bs.unit_price IS NULL);

    ALTER TABLE booking_seats
      ALTER COLUMN section_name SET DEFAULT 'General',
      ALTER COLUMN section_name SET NOT NULL,
      ALTER COLUMN unit_price SET DEFAULT 0,
      ALTER COLUMN unit_price SET NOT NULL;

    CREATE TABLE IF NOT EXISTS seat_holds (
      event_id BIGINT NOT NULL
        REFERENCES events(id) ON DELETE CASCADE,
      seat_number INTEGER NOT NULL CHECK (seat_number > 0),
      user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (event_id, seat_number)
    );

    ALTER TABLE booking_seats
      ADD COLUMN IF NOT EXISTS event_id BIGINT REFERENCES events(id) ON DELETE RESTRICT;

    UPDATE booking_seats bs
    SET event_id = b.event_id
    FROM bookings b
    WHERE bs.booking_id = b.id
      AND bs.event_id IS NULL
      AND b.event_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS bookings_user_id_idx ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS bookings_event_id_idx ON bookings(event_id);
    CREATE INDEX IF NOT EXISTS seat_holds_expires_at_idx
      ON seat_holds(expires_at);
    CREATE UNIQUE INDEX IF NOT EXISTS booking_seats_event_seat_idx
      ON booking_seats(event_id, seat_number)
      WHERE event_id IS NOT NULL;
  `);

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const customerPassword = process.env.SEED_CUSTOMER_PASSWORD;
  if (!adminPassword && !customerPassword) return;
  if (!adminPassword || !customerPassword) {
    throw new Error(
      "Set both SEED_ADMIN_PASSWORD and SEED_CUSTOMER_PASSWORD to seed the initial users."
    );
  }


  const [adminPasswordHash, customerPasswordHash] = await Promise.all([
    bcrypt.hash(adminPassword, 12),
    bcrypt.hash(customerPassword, 12),
  ]);
  await pool.query(
    `INSERT INTO users (username, password_hash, role)
     VALUES
       ('admin', $1, 'admin'),
       ('customer1', $2, 'customer')
     ON CONFLICT (username) DO NOTHING`,
    [adminPasswordHash, customerPasswordHash]
  );
}

export default pool;
