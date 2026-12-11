# Booking routes guide

This document explains `src/routes/booking.routes.ts`: authentication,
idempotent booking creation, temporary seat holds, ticket creation, and the
booking read/update/cancel routes.

## Route map

The router is mounted at `/api/bookings` and applies `requireAuth` to every
route.

| Method and path | Purpose | Important behavior |
| --- | --- | --- |
| `POST /api/bookings` | Create a booking | Requires currently active seat holds owned by the signed-in user; creates booking, seat rows, and ticket in one PostgreSQL transaction. Optionally accepts `Idempotency-Key`. |
| `GET /api/bookings` | List current user's bookings | Includes event details and seat numbers; results are scoped to the authenticated user. |
| `GET /api/bookings/:id` | Read one booking | Returns only a booking owned by the authenticated user. |
| `PUT /api/bookings/:id` | Change a booking's event/seats | Requires an owned, confirmed booking; PostgreSQL uniqueness prevents taking a seat already assigned elsewhere. |
| `DELETE /api/bookings/:id` | Cancel a booking | Cancels an owned confirmed booking, removes its seat rows, and publishes updated seat availability. |

## Booking creation block diagram

```mermaid
flowchart TD
    A["POST /api/bookings<br/>Authorization: Bearer JWT<br/>Body: eventId, seats<br/>Optional: Idempotency-Key"] --> B["requireAuth verifies JWT"]
    B --> C["Validate eventId and unique positive seat numbers"]
    C --> D{"Idempotency-Key provided?"}
    D -- No --> H["Continue to booking transaction"]
    D -- Yes --> E["Hash canonical payload<br/>(eventId + sorted seats)<br/>Hash key and scope by user ID"]
    E --> F{"Cached response in Redis?"}
    F -- Same payload --> G["Replay cached status/body<br/>Idempotency-Replayed: true"]
    F -- Different payload --> X["409: key reused with different payload"]
    F -- No cached response --> I["Acquire Redis lock<br/>NX, 30-second expiry"]
    I --> J{"Lock acquired?"}
    J -- No --> K{"Response completed meanwhile?"}
    K -- Yes, same payload --> G
    K -- Yes, different payload --> X
    K -- No --> L["409 in progress<br/>Retry-After: 1"]
    J -- Yes --> H
    H --> M["Begin PostgreSQL transaction"]
    M --> N["Lock event row; validate event and capacity"]
    N --> O["Verify all requested seats have<br/>live holds owned by this user"]
    O --> P["Insert confirmed booking"]
    P --> Q["Insert booking_seats rows"]
    Q --> R["Delete consumed seat_holds"]
    R --> S["Insert ticket with unique code"]
    S --> T["Commit transaction"]
    T --> U{"Idempotency-Key provided?"}
    U -- Yes --> V["Cache successful response in Redis<br/>for 24 hours"]
    U -- No --> W["Publish updated seat availability"]
    V --> W
    W --> Y["Return 201 with booking and ticket"]
    M -. error .-> Z["Rollback transaction"]
```

## `POST /api/bookings` details

### Request validation

The handler requires:

```json
{
  "eventId": 1,
  "seats": [1, 2]
}
```

- `eventId` must be a positive safe integer.
- `seats` must be a non-empty array of unique positive safe integers.
- If supplied, `Idempotency-Key` must contain 1–200 visible ASCII characters.

Invalid request data returns `400 Bad Request`.

### Redis idempotency

Idempotency is optional. When a key is supplied:

1. The requested seats are sorted before hashing the payload. This makes
   `[1, 2]` and `[2, 1]` equivalent for the same event.
2. The idempotency key itself is SHA-256 hashed before being used in a Redis
   key. The Redis key includes the authenticated user ID, so two users can use
   the same header value without sharing a result.
3. If Redis already has a result for that user/key:
   - A matching payload gets the original status and response body, with
     `Idempotency-Replayed: true`.
   - A different payload gets `409 Conflict`.
4. If there is no result, the handler attempts to set a Redis lock with `NX`
   and a 30-second expiry. A concurrent request gets a chance to check for a
   completed result; otherwise it receives `409 Conflict` and
   `Retry-After: 1`.
5. After a successful PostgreSQL commit, the `201` response body and payload
   hash are cached in Redis for 24 hours.
6. The lock is deleted using a compare-and-delete Lua script. This prevents a
   request from deleting a lock that expired and was acquired by another
   request.

Requests without `Idempotency-Key` skip the Redis result/lock steps and are
not protected from duplicate submission retries.

### PostgreSQL transaction

After idempotency checks, the handler:

1. Begins a transaction and locks the selected event row with `FOR UPDATE`.
2. Verifies that the event exists and the requested seat numbers do not exceed
   its capacity.
3. Locks and verifies an unexpired `seat_holds` row for each requested seat,
   matching both event and authenticated user.
4. Inserts a confirmed booking and its `booking_seats` rows.
5. Deletes the consumed temporary seat holds.
6. Inserts a ticket using event title, location, start date/time, confirmed
   status, and a randomly generated ticket code.
7. Commits. Any failure before commit rolls the transaction back, so the
   booking, seats, hold consumption, and ticket are atomic.
8. Publishes updated live availability and returns the booking and ticket.

If a seat is no longer held by this user, the API returns `409 Conflict` and
asks the client to select again. A collision on the unique event-seat index
also returns `409 Conflict`.

## Other handlers

### `GET /api/bookings`

Queries bookings for `request.user.id`, joins their event, and aggregates
their seat numbers. Customers cannot use this route to list another user's
bookings.

### `GET /api/bookings/:id`

Uses the booking ID and authenticated user ID together. If no owned booking
is found, returns `404 Booking not found`.

### `PUT /api/bookings/:id`

Validates the new event and seats, locks the owned booking, and requires its
status to be `confirmed`. It replaces the booking's seat rows, updates the
event and total price, commits, then publishes availability for both the
previous and new events when they differ.

### `DELETE /api/bookings/:id`

Changes an owned confirmed booking to `cancelled`, removes its seat rows, and
publishes availability for the event. If there is no active booking matching
both ID and owner, returns `404`.

## Dependencies and data stores

- **PostgreSQL** is the source of truth for users, events, bookings,
  `booking_seats`, tickets, and temporary `seat_holds`.
- **Redis** stores optional idempotency response records and short-lived
  in-progress locks.
- **Socket.IO** receives seat-availability updates through
  `publishSeatAvailability` after a booking is committed, updated, or
  cancelled.
- **JWT authentication** is applied to all routes by `router.use(requireAuth)`.

The code does not perform payment-provider verification. The booking POST
creates a confirmed booking and ticket when called by the checkout flow.
