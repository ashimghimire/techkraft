import { Router } from "express";
import { createHash, randomBytes, randomUUID } from "crypto";
import pool from "../db";
import redis from "../redis";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth.middleware";
import { publishSeatAvailability } from "../realtime/seats";

const router = Router();
router.use(requireAuth);

async function getBooking(userId: number, bookingId: string | string[] | undefined) {
  const result = await pool.query(
    `SELECT b.id, b.user_id, b.status, b.total_price,
            b.created_at, b.updated_at
     FROM bookings b
     WHERE b.id = $1 AND b.user_id = $2`,
    [bookingId, userId]
  );
  return result.rows[0];
 
}

function validSeats(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((seat) => Number.isSafeInteger(seat) && seat > 0) &&
    new Set(value).size === value.length
  );
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String(error.code);
  }
  return undefined;
}

const releaseLockScript = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  end
  return 0
`;

router.post("/", async (request: AuthenticatedRequest, response) => {
  const { eventId, seats } = request.body ?? {};
  const id = Number(eventId);
  if (!Number.isSafeInteger(id) || id < 1 || !validSeats(seats)) {
    response.status(400).json({
      message: "Provide a valid eventId and a non-empty array of unique positive seat numbers.",
    });
    return;
  }

  const idempotencyKey = request.get("Idempotency-Key");
  if (idempotencyKey !== undefined && !/^[\x21-\x7E]{1,200}$/.test(idempotencyKey)) {
    response.status(400).json({
      message: "Idempotency-Key must contain 1-200 visible ASCII characters.",
    });
    return;
  }

  const sortedSeats = [...seats].sort((a, b) => a - b);
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ eventId: id, seats: sortedSeats }))
    .digest("hex");
  const keyDigest = idempotencyKey
    ? createHash("sha256").update(idempotencyKey).digest("hex")
    : undefined;
  const cacheKey = keyDigest
    ? `booking:idempotency:${request.user!.id}:${keyDigest}`
    : undefined;
  const lockKey = cacheKey ? `${cacheKey}:lock` : undefined;
  const lockToken = cacheKey ? randomUUID() : undefined;
  let ownsLock = false;

  try {
    if (cacheKey && lockKey && lockToken) {
      const cachedResponse = await redis.get(cacheKey);
      if (cachedResponse) {
        const cached = JSON.parse(cachedResponse) as {
          payloadHash: string;
          status: number;
          body: unknown;
        };
        if (cached.payloadHash !== payloadHash) {
          response.status(409).json({
            message: "This Idempotency-Key was already used with a different request payload.",
          });
          return;
        }
        response.set("Idempotency-Replayed", "true");
        response.status(cached.status).json(cached.body);
        return;
      }

      const lockResult = await redis.set(lockKey, lockToken, {
        NX: true,
        EX: 30,
      });
      if (lockResult !== "OK") {
        const completedResponse = await redis.get(cacheKey);
        if (completedResponse) {
          const cached = JSON.parse(completedResponse) as {
            payloadHash: string;
            status: number;
            body: unknown;
          };
          if (cached.payloadHash !== payloadHash) {
            response.status(409).json({
              message: "This Idempotency-Key was already used with a different request payload.",
            });
            return;
          }
          response.set("Idempotency-Replayed", "true");
          response.status(cached.status).json(cached.body);
          return;
        }
        response.set("Retry-After", "1");
        response.status(409).json({
          message: "A request with this Idempotency-Key is already in progress.",
        });
        return;
      }
      ownsLock = true;

      const racedResponse = await redis.get(cacheKey);
      if (racedResponse) {
        const cached = JSON.parse(racedResponse) as {
          payloadHash: string;
          status: number;
          body: unknown;
        };
        if (cached.payloadHash !== payloadHash) {
          response.status(409).json({
            message: "This Idempotency-Key was already used with a different request payload.",
          });
          return;
        }
        response.set("Idempotency-Replayed", "true");
        response.status(cached.status).json(cached.body);
        return;
      }
    }

    const client = await pool.connect();
    let responseBody: Record<string, unknown>;
    try {
      await client.query("BEGIN");
      const eventResult = await client.query(
        "SELECT id, price, capacity FROM events WHERE id = $1 FOR UPDATE",
        [id]
      );
      const event = eventResult.rows[0] as
        | { id: number; price: string; capacity: number }
        | undefined;
      if (!event) {
        await client.query("ROLLBACK");
        response.status(404).json({ message: "Event not found." });
        return;
      }
      if (seats.some((seat) => seat > event.capacity)) {
        await client.query("ROLLBACK");
        response.status(400).json({ message: "A selected seat is outside event capacity." });
        return;
      }

      const sectionsResult = await client.query(
        `SELECT section_name, capacity, price
         FROM event_seat_sections
         WHERE event_id = $1
         ORDER BY section_order`,
        [id]
      );
      let nextSectionSeat = 1;
      const seatPricing = new Map<number, { name: string; price: number }>();
      for (const section of sectionsResult.rows) {
        const capacity = Number(section.capacity);
        const endSeat = nextSectionSeat + capacity - 1;
        for (let seatNumber = nextSectionSeat; seatNumber <= endSeat; seatNumber += 1) {
          seatPricing.set(seatNumber, {
            name: String(section.section_name),
            price: Number(section.price),
          });
        }
        nextSectionSeat = endSeat + 1;
      }
      if (seats.some((seat) => !seatPricing.has(seat))) {
        await client.query("ROLLBACK");
        response.status(400).json({
          message: "One or more selected seats are not assigned to a section.",
        });
        return;
      }
      const selectedSeatPricing = seats.map((seat) => seatPricing.get(seat)!);
      const totalPrice = selectedSeatPricing.reduce(
        (total, section) => total + section.price,
        0
      );

      const holdsResult = await client.query(
        `SELECT seat_number
         FROM seat_holds
         WHERE event_id = $1
           AND user_id = $2
           AND seat_number = ANY($3::integer[])
           AND expires_at > NOW()
         FOR UPDATE`,
        [id, request.user!.id, seats]
      );
      if (holdsResult.rowCount !== seats.length) {
        await client.query("ROLLBACK");
        response.status(409).json({
          message: "One or more selected seats are no longer held. Please select them again.",
        });
        return;
      }

      const bookingResult = await client.query(
        `INSERT INTO bookings (user_id, event_id, total_price)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [request.user!.id, id, totalPrice]
      );
      const bookingId = bookingResult.rows[0].id as number;
      await client.query(
        `INSERT INTO booking_seats (
           booking_id, event_id, seat_number, section_name, unit_price
         )
         SELECT $1, $2, allocation.seat_number,
                allocation.section_name, allocation.unit_price
         FROM UNNEST(
           $3::integer[], $4::text[], $5::numeric[]
         ) AS allocation(seat_number, section_name, unit_price)`,
        [
          bookingId,
          id,
          seats,
          selectedSeatPricing.map((section) => section.name),
          selectedSeatPricing.map((section) => section.price),
        ]
      );
      await client.query(
        `DELETE FROM seat_holds
         WHERE event_id = $1 AND user_id = $2 AND seat_number = ANY($3::integer[])`,
        [id, request.user!.id, seats]
      );

      const ticketCode = `TK-${randomBytes(8).toString("hex").toUpperCase()}`;
      const ticketResult = await client.query(
        `INSERT INTO tickets (
           booking_id, title, location, date, time, status, status_style, code
         )
         SELECT $1, title, location, starts_at::date, starts_at::time,
                'Confirmed', 'bg-emerald-50 text-emerald-700', $2
         FROM events
         WHERE id = $3
         RETURNING id, booking_id, title, location, date, time,
                   status, status_style, code`,
        [bookingId, ticketCode, id]
      );

      await client.query("COMMIT");
      responseBody = {
        message: "Booking created.",
        booking: await getBooking(request.user!.id, String(bookingId)),
        ticket: ticketResult.rows[0],
      };
    } catch (error) {
      await client.query("ROLLBACK");
      if (
        getErrorCode(error) === "23505" &&
        typeof error === "object" &&
        error !== null &&
        "constraint" in error &&
        error.constraint === "booking_seats_event_seat_idx"
      ) {
        response.status(409).json({ message: "One or more selected seats are already booked." });
        return;
      }
      throw error;
    } finally {
      client.release();
    }

    if (cacheKey && payloadHash) {
      await redis.set(
        cacheKey,
        JSON.stringify({ payloadHash, status: 201, body: responseBody }),
        { EX: 24 * 60 * 60 }
      );
    }
    await publishSeatAvailability(id);
    response.status(201).json(responseBody);
  } finally {
    if (ownsLock && lockKey && lockToken) {
      try {
        await redis.eval(releaseLockScript, {
          keys: [lockKey],
          arguments: [lockToken],
        });
      } catch (error) {
        console.error("Unable to release booking idempotency lock:", error);
      }
    }
  }
});

router.get("/", async (request: AuthenticatedRequest, response) => {
  const result = await pool.query(
    `SELECT b.id, b.event_id, b.status, b.total_price, b.created_at,
            e.title AS event_title, e.location, e.starts_at,
            COALESCE(
              ARRAY_AGG(bs.seat_number ORDER BY bs.seat_number)
                FILTER (WHERE bs.seat_number IS NOT NULL),
              '{}'
            ) AS seats
     FROM bookings b
     JOIN events e ON e.id = b.event_id
     LEFT JOIN booking_seats bs ON bs.booking_id = b.id
     WHERE b.user_id = $1
     GROUP BY b.id, e.id
     ORDER BY b.created_at DESC`,
    [request.user!.id]
  );
  response.json({ bookings: result.rows });
});

router.get("/:id", async (request: AuthenticatedRequest, response) => {
  const booking = await getBooking(request.user!.id, request.params.id);
  if (!booking) {
    response.status(404).json({ message: "Booking not found." });
    return;
  }
  response.json({ booking });
});

router.put("/:id", async (request: AuthenticatedRequest, response) => {
  const eventId = Number(request.body?.eventId);
  const seats: unknown = request.body?.seats;
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !validSeats(seats)) {
    response.status(400).json({ message: "Provide a valid eventId and seats array." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const bookingResult = await client.query(
      `SELECT id, status, event_id FROM bookings
       WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [request.params.id, request.user!.id]
    );
    const booking = bookingResult.rows[0] as
      | { id: number; status: string; event_id: number }
      | undefined;
    if (!booking) {
      await client.query("ROLLBACK");
      response.status(404).json({ message: "Booking not found." });
      return;
    }
    if (booking.status !== "confirmed") {
      await client.query("ROLLBACK");
      response.status(409).json({ message: "Cancelled bookings cannot be changed." });
      return;
    }

    const eventResult = await client.query(
      "SELECT id, price, capacity FROM events WHERE id = $1 FOR UPDATE",
      [eventId]
    );
    const event = eventResult.rows[0] as
      | { id: number; price: string; capacity: number }
      | undefined;
    if (!event) {
      await client.query("ROLLBACK");
      response.status(404).json({ message: "Event not found." });
      return;
    }
    if (seats.some((seat) => seat > event.capacity)) {
      await client.query("ROLLBACK");
      response.status(400).json({ message: "A selected seat is outside event capacity." });
      return;
    }

    const sectionsResult = await client.query(
      `SELECT section_name, capacity, price
       FROM event_seat_sections
       WHERE event_id = $1
       ORDER BY section_order`,
      [eventId]
    );
    let firstSeat = 1;
    const seatPricing = new Map<number, { name: string; price: number }>();
    for (const section of sectionsResult.rows) {
      const capacity = Number(section.capacity);
      const endSeat = firstSeat + capacity - 1;
      for (let seatNumber = firstSeat; seatNumber <= endSeat; seatNumber += 1) {
        seatPricing.set(seatNumber, {
          name: String(section.section_name),
          price: Number(section.price),
        });
      }
      firstSeat = endSeat + 1;
    }
    if (seats.some((seat) => !seatPricing.has(seat))) {
      await client.query("ROLLBACK");
      response.status(400).json({
        message: "One or more selected seats are not assigned to a section.",
      });
      return;
    }
    const selectedSeatPricing = seats.map((seat) => seatPricing.get(seat)!);
    const totalPrice = selectedSeatPricing.reduce(
      (total, section) => total + section.price,
      0
    );

    await client.query("DELETE FROM booking_seats WHERE booking_id = $1", [
      booking.id,
    ]);
    await client.query(
      `INSERT INTO booking_seats (
         booking_id, event_id, seat_number, section_name, unit_price
       )
       SELECT $1, $2, allocation.seat_number,
              allocation.section_name, allocation.unit_price
       FROM UNNEST(
         $3::integer[], $4::text[], $5::numeric[]
       ) AS allocation(seat_number, section_name, unit_price)`,
      [
        booking.id,
        eventId,
        seats,
        selectedSeatPricing.map((section) => section.name),
        selectedSeatPricing.map((section) => section.price),
      ]
    );
    await client.query(
      `UPDATE bookings
       SET event_id = $2, total_price = $3, updated_at = NOW()
       WHERE id = $1`,
      [booking.id, eventId, totalPrice]
    );
    await client.query(
      `UPDATE tickets
       SET title = e.title, location = e.location,
           date = e.starts_at::date, time = e.starts_at::time
       FROM events e
       WHERE tickets.booking_id = $1 AND e.id = $2`,
      [booking.id, eventId]
    );
    await client.query("COMMIT");
    await publishSeatAvailability(Number(booking.event_id));
    if (Number(booking.event_id) !== eventId) {
      await publishSeatAvailability(eventId);
    }
    response.json({
      message: "Booking updated.",
      booking: await getBooking(request.user!.id, String(booking.id)),
    });
  } catch (error) {
    await client.query("ROLLBACK");
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      response.status(409).json({ message: "One or more selected seats are already booked." });
      return;
    }
    throw error;
  } finally {
    client.release();
  }
});

router.delete("/:id", async (request: AuthenticatedRequest, response) => {
  const result = await pool.query(
    `UPDATE bookings SET status = 'cancelled', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND status = 'confirmed'
     RETURNING id, event_id`,
    [request.params.id, request.user!.id]
  );
  if (!result.rowCount) {
    response.status(404).json({ message: "Active booking not found." });
    return;
  }
  await pool.query("DELETE FROM booking_seats WHERE booking_id = $1", [
    result.rows[0].id,
  ]);
  await publishSeatAvailability(Number(result.rows[0].event_id));
  response.status(204).end();
});

export default router;
