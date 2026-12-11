# Ticket Booking API

## Setup

1. Create a PostgreSQL database named `ticket_booking`.
2. Start Redis and PostgreSQL. Copy `.env.example` to `.env` and set `DATABASE_URL`, `REDIS_URL`, and a random `JWT_SECRET` of at least 32 characters. To seed initial users, also set strong `SEED_ADMIN_PASSWORD` and `SEED_CUSTOMER_PASSWORD` values.
3. Run `npm install`, then `npm run dev`.

The API creates its tables and indexes on startup. When both seed passwords are set, it inserts the `admin` and `customer1` accounts with bcrypt-hashed passwords; existing usernames are left unchanged. It listens on port `5000` by default.
Open the interactive Swagger UI at `http://localhost:5000/api-docs` or download the OpenAPI JSON from `http://localhost:5000/api-docs/openapi.json`.
If you do not seed an administrator, promote a registered user in PostgreSQL when needed:

```sql
UPDATE users SET role = 'admin' WHERE username = 'your-username';
```

After role changes, log in again to receive a token with the updated role.

## Routes

All responses use JSON unless a successful delete returns `204 No Content`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Health check |
| POST | `/api/auth/register` | Public | Create an account |
| POST | `/api/auth/login` | Public | Log in |
| POST | `/api/login` | Public | Login alias for the web client |
| GET | `/api/auth/me` | Signed in | Read current account |
| PATCH | `/api/auth/me` | Signed in | Update username and/or password |
| DELETE | `/api/auth/me` | Signed in | Delete current account |
| GET | `/api/events` | Public | List events |
| GET | `/api/events/:id/seats` | Public | Read booked and available seat numbers |
| GET | `/api/events/:id` | Public | Read one event |
| POST | `/api/events` | Admin | Create an event |
| PUT/PATCH | `/api/events/:id` | Admin | Replace/update an event |
| DELETE | `/api/events/:id` | Admin | Delete an event with no bookings |
| POST | `/api/bookings` | Signed in | Book seats for an event |
| GET | `/api/bookings` | Signed in | List the signed-in user's bookings |
| GET | `/api/bookings/:id` | Booking owner | Read a booking |
| PUT | `/api/bookings/:id` | Booking owner | Change event and seats |
| DELETE | `/api/bookings/:id` | Booking owner | Cancel a booking |
| GET | `/api/tickets` | Signed in | List the signed-in user's tickets (admins see all) |

Send the login/register token in the `Authorization: Bearer <token>` header for protected routes.

For `POST /api/bookings`, send an `Idempotency-Key` header (1-200 visible ASCII characters, unique per booking attempt) to safely retry requests. Redis scopes the key to the authenticated user and stores a hash of the request payload. Repeating the same key and payload replays the original successful response for 24 hours and sets `Idempotency-Replayed: true`; reusing a key with a different payload returns `409`. A concurrent in-progress retry returns `409` with `Retry-After: 1`. Requests without the header remain supported but are not idempotent.

## Live seat updates

The Socket.IO server uses the same HTTP port as the REST API. Connect to
`http://localhost:5000` with the signed-in user's JWT in the Socket.IO `auth`
object, then emit `join-event` with an event ID. The server responds with
`seats:update` and broadcasts personalized updates to everyone watching that
event.

Clicking a free seat should emit `seat-booked` with `{ "eventId": 1,
"seatNumber": 3 }`. The acknowledgement returns `{ "ok": true,
"availability": ... }` when the seat is held, or `{ "ok": false,
"message": "..." }` if it is unavailable. Holds are stored in PostgreSQL for
10 minutes. Emit `seat-released` with the same payload to release one of your
holds before checkout. A completed `POST /api/bookings` must include seats
currently held by that user; it consumes those holds and creates the booking
and ticket atomically. Abandoned or expired holds become available again.

Availability payload shape:

```json
{
  "eventId": 1,
  "capacity": 15,
  "bookedSeats": [2, 5],
  "heldSeats": [3],
  "myHeldSeats": [],
  "availableSeats": [1, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
}
```

Send `leave-event` with the event ID to stop receiving its updates. Invalid
event subscriptions receive `seats:error`. Deleted events emit `event:deleted`.
Set `CLIENT_ORIGIN` to the browser app's origin to configure Socket.IO CORS.

### Example payloads

Register/login:

```json
{ "username": "alex", "password": "StrongPass1" }
```

Create event (admin):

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

Create booking:

```json
{ "eventId": 1, "seats": [1, 2] }
```

Passwords are stored as bcrypt hashes. Seat uniqueness is enforced by PostgreSQL so two active bookings cannot reserve the same event seat.

Event seat numbers are assigned consecutively in VIP, Front Row, then General order. Each section has its own capacity and per-seat price; booking totals are calculated by the API from the selected seats' sections.
