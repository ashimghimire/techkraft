import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import pool from "../db";

interface SeatSocket extends Socket {
  data: {
    userId?: number;
  };
}

export interface SeatAvailability {
  eventId: number;
  capacity: number;
  bookedSeats: number[];
  heldSeats: number[];
  myHeldSeats: number[];
  availableSeats: number[];
  seatSections: Array<{
    name: string;
    capacity: number;
    price: number;
    startSeat: number;
    endSeat: number;
  }>;
}

interface SeatActionResult {
  ok: boolean;
  message?: string;
  availability?: SeatAvailability;
}

let socketServer: Server | undefined;

export async function getSeatAvailability(
  eventId: number,
  userId = 0
): Promise<SeatAvailability | null> {
  const result = await pool.query(
    `SELECT e.capacity,
            COALESCE((
              SELECT ARRAY_AGG(DISTINCT bs.seat_number ORDER BY bs.seat_number)
              FROM bookings b
              JOIN booking_seats bs ON bs.booking_id = b.id
              WHERE b.event_id = e.id
                AND b.status = 'confirmed'
                AND COALESCE(bs.event_id, b.event_id) = e.id
            ), '{}') AS booked_seats,
            COALESCE((
              SELECT ARRAY_AGG(sh.seat_number ORDER BY sh.seat_number)
              FROM seat_holds sh
              WHERE sh.event_id = e.id AND sh.expires_at > NOW()
            ), '{}') AS held_seats,
            COALESCE((
              SELECT ARRAY_AGG(sh.seat_number ORDER BY sh.seat_number)
              FROM seat_holds sh
              WHERE sh.event_id = e.id
                AND sh.user_id = $2
                AND sh.expires_at > NOW()
            ), '{}') AS my_held_seats
     FROM events e
     WHERE e.id = $1`,
    [eventId, userId]
  );
  const row = result.rows[0] as
    | {
        capacity: number;
        booked_seats: number[];
        held_seats: number[];
        my_held_seats: number[];
      }
    | undefined;
  if (!row) return null;

  const sectionsResult = await pool.query(
    `SELECT section_name AS name, capacity, price
     FROM event_seat_sections
     WHERE event_id = $1
     ORDER BY section_order`,
    [eventId]
  );
  let nextSeat = 1;
  const seatSections = sectionsResult.rows.map((section) => {
    const capacity = Number(section.capacity);
    const startSeat = nextSeat;
    const endSeat = nextSeat + capacity - 1;
    nextSeat += capacity;
    return {
      name: String(section.name),
      capacity,
      price: Number(section.price),
      startSeat,
      endSeat,
    };
  });

  const bookedSeats = row.booked_seats.map(Number);
  const heldSeats = row.held_seats.map(Number);
  const blockedSeats = new Set([...bookedSeats, ...heldSeats]);
  return {
    eventId,
    capacity: row.capacity,
    bookedSeats,
    heldSeats,
    myHeldSeats: row.my_held_seats.map(Number),
    availableSeats: Array.from(
      { length: row.capacity },
      (_unused, index) => index + 1
    ).filter((seat) => !blockedSeats.has(seat)),
    seatSections,
  };
}

async function publishPersonalizedAvailability(eventId: number): Promise<void> {
  if (!socketServer) return;
  const sockets = await socketServer.in(`event:${eventId}`).fetchSockets();
  await Promise.all(
    sockets.map(async (socket) => {
      const userId = (socket.data as { userId?: number }).userId;
      if (!userId) return;
      const availability = await getSeatAvailability(eventId, userId);
      if (availability) socket.emit("seats:update", availability);
    })
  );
}

async function holdSeat(
  eventId: number,
  seatNumber: number,
  userId: number
): Promise<SeatActionResult> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const eventResult = await client.query(
      "SELECT capacity FROM events WHERE id = $1 FOR UPDATE",
      [eventId]
    );
    const event = eventResult.rows[0] as { capacity: number } | undefined;
    if (!event) {
      await client.query("ROLLBACK");
      return { ok: false, message: "Event not found." };
    }
    if (seatNumber > event.capacity) {
      await client.query("ROLLBACK");
      return { ok: false, message: "Seat number is outside event capacity." };
    }
    const sectionResult = await client.query(
      `SELECT section_name, capacity
       FROM event_seat_sections
       WHERE event_id = $1
       ORDER BY section_order`,
      [eventId]
    );
    let firstSeat = 1;
    const seatExistsInSection = sectionResult.rows.some((section) => {
      const lastSeat = firstSeat + Number(section.capacity) - 1;
      const matches = seatNumber >= firstSeat && seatNumber <= lastSeat;
      firstSeat = lastSeat + 1;
      return matches;
    });
    if (!seatExistsInSection) {
      await client.query("ROLLBACK");
      return { ok: false, message: "This seat is not assigned to a section." };
    }

    await client.query(
      "DELETE FROM seat_holds WHERE event_id = $1 AND expires_at <= NOW()",
      [eventId]
    );
    const bookingResult = await client.query(
      `SELECT 1
       FROM bookings b
       JOIN booking_seats bs ON bs.booking_id = b.id
       WHERE b.event_id = $1
         AND b.status = 'confirmed'
         AND bs.seat_number = $2
       LIMIT 1`,
      [eventId, seatNumber]
    );
    if (bookingResult.rowCount) {
      await client.query("ROLLBACK");
      return { ok: false, message: "This seat has already been booked." };
    }

    const insertResult = await client.query(
      `INSERT INTO seat_holds (event_id, seat_number, user_id, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')
       ON CONFLICT (event_id, seat_number) DO NOTHING
       RETURNING seat_number`,
      [eventId, seatNumber, userId]
    );
    if (!insertResult.rowCount) {
      const existingResult = await client.query(
        `SELECT user_id
         FROM seat_holds
         WHERE event_id = $1 AND seat_number = $2 AND expires_at > NOW()`,
        [eventId, seatNumber]
      );
      if (Number(existingResult.rows[0]?.user_id) !== userId) {
        await client.query("ROLLBACK");
        return { ok: false, message: "This seat is being held by another customer." };
      }
    }

    await client.query("COMMIT");
    return { ok: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function releaseSeat(
  eventId: number,
  seatNumber: number,
  userId: number
): Promise<void> {
  await pool.query(
    `DELETE FROM seat_holds
     WHERE event_id = $1 AND seat_number = $2 AND user_id = $3`,
    [eventId, seatNumber, userId]
  );
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

export function attachSeatSocketServer(io: Server): void {
  socketServer = io;
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const secret = process.env.JWT_SECRET;
    if (typeof token !== "string" || !secret) {
      next(new Error("Authentication required."));
      return;
    }

    try {
      const payload = jwt.verify(token, secret);
      if (
        typeof payload === "string" ||
        typeof payload.sub !== "string" ||
        (payload.role !== "customer" && payload.role !== "admin")
      ) {
        next(new Error("Invalid authentication token."));
        return;
      }
      const userId = Number(payload.sub);
      if (!Number.isSafeInteger(userId) || userId < 1) {
        next(new Error("Invalid authentication token."));
        return;
      }
      socket.data.userId = userId;
      next();
    } catch {
      next(new Error("Invalid or expired authentication token."));
    }
  });

  io.on("connection", (rawSocket) => {
    const socket = rawSocket as SeatSocket;
    const userId = socket.data.userId!;

    socket.on("join-event", async (value: unknown) => {
      const eventId = Number(value);
      if (!isPositiveInteger(eventId)) {
        socket.emit("seats:error", { message: "Invalid event ID." });
        return;
      }

      try {
        await socket.join(`event:${eventId}`);
        const availability = await getSeatAvailability(eventId, userId);
        if (!availability) {
          await socket.leave(`event:${eventId}`);
          socket.emit("seats:error", { eventId, message: "Event not found." });
          return;
        }
        socket.emit("seats:update", availability);
      } catch (error) {
        console.error("Unable to load event seat availability:", error);
        socket.emit("seats:error", {
          eventId,
          message: "Unable to load seat availability.",
        });
      }
    });

    socket.on(
      "seat-booked",
      async (
        payload: { eventId?: unknown; seatNumber?: unknown },
        acknowledge?: (result: SeatActionResult) => void
      ) => {
        const eventId = Number(payload?.eventId);
        const seatNumber = Number(payload?.seatNumber);
        if (!isPositiveInteger(eventId) || !isPositiveInteger(seatNumber)) {
          acknowledge?.({ ok: false, message: "Invalid event or seat number." });
          return;
        }
        if (!socket.rooms.has(`event:${eventId}`)) {
          acknowledge?.({ ok: false, message: "Join the event before holding a seat." });
          return;
        }

        try {
          const result = await holdSeat(eventId, seatNumber, userId);
          if (!result.ok) {
            const availability = await getSeatAvailability(eventId, userId);
            if (availability) result.availability = availability;
            acknowledge?.(result);
            return;
          }
          await publishPersonalizedAvailability(eventId);
          const availability = await getSeatAvailability(eventId, userId);
          if (availability) result.availability = availability;
          acknowledge?.(result);
        } catch (error) {
          console.error("Unable to hold event seat:", error);
          acknowledge?.({ ok: false, message: "Unable to hold this seat right now." });
        }
      }
    );

    socket.on(
      "seat-released",
      async (
        payload: { eventId?: unknown; seatNumber?: unknown },
        acknowledge?: (result: SeatActionResult) => void
      ) => {
        const eventId = Number(payload?.eventId);
        const seatNumber = Number(payload?.seatNumber);
        if (!isPositiveInteger(eventId) || !isPositiveInteger(seatNumber)) {
          acknowledge?.({ ok: false, message: "Invalid event or seat number." });
          return;
        }
        if (!socket.rooms.has(`event:${eventId}`)) {
          acknowledge?.({ ok: false, message: "Join the event before releasing a seat." });
          return;
        }

        try {
          await releaseSeat(eventId, seatNumber, userId);
          await publishPersonalizedAvailability(eventId);
          const availability = await getSeatAvailability(eventId, userId);
          acknowledge?.(
            availability ? { ok: true, availability } : { ok: true }
          );
        } catch (error) {
          console.error("Unable to release event seat:", error);
          acknowledge?.({ ok: false, message: "Unable to release this seat right now." });
        }
      }
    );

    socket.on("leave-event", (value: unknown) => {
      const eventId = Number(value);
      if (isPositiveInteger(eventId)) {
        void socket.leave(`event:${eventId}`);
      }
    });
  });
}

export async function publishSeatAvailability(eventId: number): Promise<void> {
  try {
    await publishPersonalizedAvailability(eventId);
  } catch (error) {
    console.error(`Unable to publish seat availability for event ${eventId}:`, error);
  }
}

export function startSeatHoldExpiration(): void {
  const timer = setInterval(async () => {
    try {
      const result = await pool.query(
        `DELETE FROM seat_holds
         WHERE expires_at <= NOW()
         RETURNING event_id`
      );
      const eventIds = new Set(result.rows.map((row) => Number(row.event_id)));
      await Promise.all(
        Array.from(eventIds, (eventId) => publishSeatAvailability(eventId))
      );
    } catch (error) {
      console.error("Unable to expire temporary seat holds:", error);
    }
  }, 5_000);
  timer.unref();
}

export function publishEventDeleted(eventId: number): void {
  socketServer?.to(`event:${eventId}`).emit("event:deleted", { eventId });
}
