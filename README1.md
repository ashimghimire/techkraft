# Ticket Booking Application

This project contains a React web application and a Node.js/Express API. PostgreSQL stores the persistent application data, and Redis supports booking idempotency and safe retries.

## Sign in as `admin` and create an event

Event creation is restricted to administrators. Use the seeded administrator
account to create events.

1. Before the admin account is first seeded, set this in
   `ticket-booking-api/.env`:

   ```dotenv
   SEED_ADMIN_PASSWORD=admin123
   ```

   The seed process does not change passwords for accounts that already exist.
   If `admin` was previously created with another password, use that existing
   password or reset the local account password before continuing.

2. Ensure both `SEED_ADMIN_PASSWORD=admin123` and
   `SEED_CUSTOMER_PASSWORD` are set because the API seed process requires both
   seed passwords when seeding accounts.
3. Start the API and frontend as described in Local setup, then open
   [http://localhost:3000/login](http://localhost:3000/login).
4. Sign in with:

   ```text
   Username: admin
   Password: admin123
   ```

5. On the dashboard choose **Add event**, enter the event details and set the
   VIP, Front Row, and General seat counts and per-seat prices, then submit.
   The event will appear in the event-selection page.

## Architecture

```mermaid
flowchart LR
    Browser["React frontend<br/>localhost:3000"]
    API["Express REST API<br/>localhost:5000"]
    Socket["Socket.IO<br/>localhost:5000"]
    PostgreSQL[("PostgreSQL<br/>persistent data")]
    Redis[("Redis<br/>idempotency cache and locks")]

    Browser -->|"HTTPS/JSON + Bearer JWT"| API
    Browser <-->|"authenticated live seat events"| Socket
    API -->|"SQL via pg"| PostgreSQL
    Socket -->|"seat holds and availability"| PostgreSQL
    API -->|"idempotency keys, response replay, locks"| Redis
```

### Main responsibilities

- **React frontend:** Login, event management, event selection, live seat selection, checkout, tickets, and account details.
- **Express API:** Authentication, authorization, event, booking, and ticket endpoints.
- **Socket.IO:** Authenticated event rooms, live seat availability, and temporary seat holds.
- **PostgreSQL:** Durable relational data including accounts, events, bookings, booking seats, tickets, and 10-minute seat holds.
- **Redis:** Short-lived locks for concurrent booking retries and cached successful booking responses for 24 hours.

The current checkout is a demo flow. Clicking **Complete booking** creates a booking and ticket, but does not process a real payment.

## Technologies and prerequisites

- Node.js and npm
- PostgreSQL 14 or newer
- Redis 6 or newer
- Git (optional, for cloning the source)

PostgreSQL and Redis must be running locally (or reachable at the configured URLs) before starting the API:

- **PostgreSQL is required** for durable records, relational constraints, and transaction-safe booking/seat operations.
- **Redis is required** for booking idempotency. The API connects to Redis during startup; starting without it is not supported.

On Windows, install PostgreSQL using the official installer at [postgresql.org/download/windows](https://www.postgresql.org/download/windows). For Redis, use a local Redis-compatible service or run the official Redis container with Docker Desktop. Alternatively, run both services in containers.

Example Docker commands (persist PostgreSQL data in a named volume):

```powershell
docker run --name ticketbooking-postgres `
  -e POSTGRES_DB=ticket_booking `
  -e POSTGRES_USER=postgres `
  -e POSTGRES_PASSWORD=change-this-local-password `
  -p 5432:5432 `
  -v ticketbooking-postgres-data:/var/lib/postgresql/data `
  -d postgres:16

docker run --name ticketbooking-redis `
  -p 6379:6379 `
  -d redis:7
```

These example containers have no production hardening. Choose secure credentials and network restrictions for shared or deployed environments.

## Environment variables

Create `ticket-booking-api/.env` from `ticket-booking-api/.env.example`. Do not commit `.env` files or put real credentials in documentation.

| Variable | Used by | Purpose | Local example/default |
| --- | --- | --- | --- |
| `PORT` | API | HTTP and Socket.IO server port | `5000` |
| `DATABASE_URL` | API | PostgreSQL connection URL; takes precedence over the individual `PG*` settings | `postgresql://postgres:<password>@localhost:5432/ticket_booking` |
| `PGHOST` | API | PostgreSQL host when `DATABASE_URL` is unset | `localhost` |
| `PGPORT` | API | PostgreSQL port when `DATABASE_URL` is unset | `5432` |
| `PGDATABASE` | API | PostgreSQL database when `DATABASE_URL` is unset | `ticket_booking` |
| `PGUSER` | API | PostgreSQL user when `DATABASE_URL` is unset | `postgres` |
| `PGPASSWORD` | API | PostgreSQL password when `DATABASE_URL` is unset | Set locally; never commit |
| `REDIS_URL` | API | Redis connection URL | `redis://localhost:6379` |
| `JWT_SECRET` | API | Signs/verifies login tokens; API requires at least 32 characters | Generate a private random value |
| `CLIENT_ORIGIN` | API | Comma-separated browser origins allowed by Socket.IO CORS | `http://localhost:3000` |
| `SEED_ADMIN_PASSWORD` | API | Optional initial `admin` account password | Set locally if seeding |
| `SEED_CUSTOMER_PASSWORD` | API | Optional initial `customer1` account password | Set locally if seeding |
| `REACT_APP_API_BASE_URL` | Frontend | Base URL for the centralized Axios client | `http://localhost:5000/api` |
| `REACT_APP_SOCKET_URL` | Frontend | Optional Socket.IO server URL; if unset, derived from the API URL | `http://localhost:5000` |

Example API `.env` (replace all placeholders locally):

```dotenv
PORT=5000
DATABASE_URL=postgresql://postgres:<your-local-password>@localhost:5432/ticket_booking
REDIS_URL=redis://localhost:6379
JWT_SECRET=<generate-a-private-random-secret-at-least-32-characters>
CLIENT_ORIGIN=http://localhost:3000
SEED_ADMIN_PASSWORD=<optional-strong-admin-password>
SEED_CUSTOMER_PASSWORD=<optional-strong-customer-password>
```

If seeding initial accounts, set **both** seed passwords. The API inserts `admin` and `customer1` only if those usernames do not already exist. If neither is set, no seed accounts are created.

Create `ticketbooking/.env.local` for the frontend:

```dotenv
REACT_APP_API_BASE_URL=http://localhost:5000/api
REACT_APP_SOCKET_URL=http://localhost:5000
```

Restart the React development server after changing frontend environment variables. `REACT_APP_*` values are included in the browser bundle; never put secrets in them.

## Local setup

The source folders are siblings:

```text
techkraft/
  ticketbooking/       # React frontend
  ticket-booking-api/  # Express API
```

1. Install and start PostgreSQL and Redis, or start the Docker containers shown above.
2. Create the PostgreSQL database if it was not created by the container:

   ```sql
   CREATE DATABASE ticket_booking;
   ```

3. Configure `ticket-booking-api/.env` and `ticketbooking/.env.local` as described above.
4. Open a PowerShell terminal in each project and install dependencies:

   ```powershell
   Set-Location D:\techkraft\ticket-booking-api
   npm install
   ```

   ```powershell
   Set-Location D:\techkraft\ticketbooking
   npm install
   ```

5. Start the API in its terminal:

   ```powershell
   npm run dev
   ```

   On startup, the API creates/updates its PostgreSQL tables and indexes.

6. Start the frontend in the other terminal:

   ```powershell
   npm start
   ```

7. Open [http://localhost:3000](http://localhost:3000). The API health check is at [http://localhost:5000/api/health](http://localhost:5000/api/health), and Swagger UI is at [http://localhost:5000/api-docs](http://localhost:5000/api-docs).

## Useful commands

Run these commands from the corresponding project folder:

| Project | Command | Purpose |
| --- | --- | --- |
| Frontend | `npm start` | Run React development server |
| Frontend | `npm test` | Run frontend tests |
| Frontend | `npm run build` | Create optimized frontend build |
| API | `npm run dev` | Run API in development mode |
| API | `npm run build` | Compile TypeScript |
| API | `npm start` | Run compiled API |

## Database overview

The API uses **PostgreSQL** through the Node `pg` connection pool. Schema initialization runs when the API starts.

| Table | Contents |
| --- | --- |
| `users` | Usernames, password hashes, roles, and timestamps |
| `events` | Event description, location, start time, price, and capacity |
| `event_seat_sections` | Per-event VIP, Front Row, and General seat counts and prices |
| `bookings` | User/event relationship, booking status, and total |
| `booking_seats` | Seats assigned to bookings, including the section and price; unique event-seat index prevents duplicate confirmed seats |
| `tickets` | Ticket code and event details associated with a booking |
| `seat_holds` | Temporary event-seat holds, owner, and expiration timestamp |

Passwords are stored as bcrypt hashes. PostgreSQL transactions ensure a booking and its ticket/seats are persisted together. A seat hold expires after 10 minutes if it is not converted into a booking.

## Redis overview

The API uses the Node `redis` client and `REDIS_URL` (default `redis://localhost:6379`).

For `POST /api/bookings`, the optional `Idempotency-Key` is scoped to the authenticated user. Redis keeps a lock while a request is running and caches a successful response for 24 hours. Retrying with the same key and payload replays that response; using the same key with a different payload returns `409 Conflict`. Redis is a cache/coordination service here; PostgreSQL remains the source of truth for bookings and tickets.

## Booking and live seats

1. Sign in to receive a JWT.
2. Select an event, then join its Socket.IO room with the JWT.
3. Event seat numbers are assigned consecutively in VIP, Front Row, then General order. Each section has its own capacity and per-seat price.
4. Selecting a seat creates a PostgreSQL hold and publishes updated availability.
5. Holds owned by other users are unavailable; the current user's held seats are shown as selected.
6. Complete booking before the 10-minute hold expires. The API verifies ownership of the holds, calculates the total from each seat's section price, inserts the booking, seats, and ticket in a transaction, then removes the holds.

Admins create events with all three section definitions, for example:

```json
{
  "title": "The Midnight Express",
  "description": "Evening service",
  "location": "Central Station",
  "startsAt": "2027-02-24T22:30:00Z",
  "seatSections": [
    { "name": "VIP", "capacity": 4, "price": 75 },
    { "name": "Front Row", "capacity": 6, "price": 50 },
    { "name": "General", "capacity": 20, "price": 25 }
  ]
}
```

The frontend Axios client sends the session JWT in the `Authorization: Bearer <token>` header. Socket.IO authentication sends the same token in its handshake `auth` object.

## Security notes

- Keep API `.env` and frontend local environment files out of source control.
- Use a unique random `JWT_SECRET` of at least 32 characters.
- Use strong, private database and seed-account passwords.
- Do not expose PostgreSQL or Redis ports to untrusted networks.
- Frontend role checks are for user experience; the API enforces authorization.
- The example payment page is not a payment processor. Integrate and verify a payment provider before accepting real payments.
