import { Router } from "express";
import { PoolClient } from "pg";
import pool from "../db";
import {
  AuthenticatedRequest,
  requireAdmin,
  requireAuth,
} from "../middleware/auth.middleware";
import {
  getSeatAvailability,
  publishEventDeleted,
  publishSeatAvailability,
} from "../realtime/seats";

const router = Router();
const sectionDefinitions = [
  { name: "VIP", order: 1 },
  { name: "Front Row", order: 2 },
  { name: "General", order: 3 },
] as const;

interface SeatSection {
  name: (typeof sectionDefinitions)[number]["name"];
  order: number;
  capacity: number;
  price: number;
}

async function getSeatSections(eventId: number) {
  const result = await pool.query(
    `SELECT section_name AS name, capacity, price
     FROM event_seat_sections
     WHERE event_id = $1
     ORDER BY section_order`,
    [eventId]
  );
  return result.rows;
}

async function replaceSeatSections(
  client: PoolClient,
  eventId: number,
  sections: SeatSection[]
) {
  await client.query("DELETE FROM event_seat_sections WHERE event_id = $1", [
    eventId,
  ]);
  await client.query(
    `INSERT INTO event_seat_sections (
       event_id, section_name, section_order, capacity, price
     )
     SELECT $1, configured.name, configured.section_order,
            configured.capacity, configured.price
     FROM JSON_TO_RECORDSET($2::json) AS configured(
       name TEXT, section_order SMALLINT, capacity INTEGER, price NUMERIC
     )`,
    [eventId, JSON.stringify(sections.map((section) => ({
      name: section.name,
      section_order: section.order,
      capacity: section.capacity,
      price: section.price,
    })))]
  );
}

function parseId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function parseEvent(body: Record<string, unknown>, partial = false) {
  const fields: Record<string, unknown> = {};
  const allowed = [
    "title",
    "description",
    "location",
    "startsAt",
    "price",
    "capacity",
    "seatSections",
  ];
  for (const field of allowed) {
    if (body[field] !== undefined) fields[field] = body[field];
  }
  const required = ["title", "description", "location", "startsAt"];
  if (!partial && required.some((field) => fields[field] === undefined)) {
    return { error: "title, description, location, startsAt, price, and capacity are required." };
  }
  if (fields.title !== undefined && (typeof fields.title !== "string" || !fields.title.trim())) {
    return { error: "title must be a non-empty string." };
  }
  if (fields.description !== undefined && typeof fields.description !== "string") {
    return { error: "description must be a string." };
  }
  if (fields.location !== undefined && (typeof fields.location !== "string" || !fields.location.trim())) {
    return { error: "location must be a non-empty string." };
  }
  if (
    fields.startsAt !== undefined &&
    (typeof fields.startsAt !== "string" || Number.isNaN(Date.parse(fields.startsAt)))
  ) {
    return { error: "startsAt must be a valid date string." };
  }
  if (fields.seatSections !== undefined) {
    if (
      !Array.isArray(fields.seatSections) ||
      fields.seatSections.length !== sectionDefinitions.length
    ) {
      return { error: "seatSections must contain VIP, Front Row, and General sections." };
    }

    const sections: SeatSection[] = [];
    for (const definition of sectionDefinitions) {
      const section = fields.seatSections.find(
        (candidate) =>
          typeof candidate === "object" &&
          candidate !== null &&
          "name" in candidate &&
          candidate.name === definition.name
      ) as Record<string, unknown> | undefined;
      if (
        !section ||
        !Number.isSafeInteger(section.capacity) ||
        Number(section.capacity) < 0 ||
        typeof section.price !== "number" ||
        !Number.isFinite(section.price) ||
        section.price < 0
      ) {
        return {
          error: `${definition.name} section requires a non-negative integer capacity and price.`,
        };
      }
      sections.push({
        name: definition.name,
        order: definition.order,
        capacity: Number(section.capacity),
        price: section.price,
      });
    }

    const totalCapacity = sections.reduce(
      (total, section) => total + section.capacity,
      0
    );
    if (!totalCapacity) {
      return { error: "At least one seat must be configured across the sections." };
    }
    fields.seatSections = sections;
    fields.capacity = totalCapacity;
    fields.price = sections.find((section) => section.name === "General")!.price;
  } else {
    if (
      fields.price !== undefined &&
      (typeof fields.price !== "number" ||
        !Number.isFinite(fields.price) ||
        fields.price < 0)
    ) {
      return { error: "price must be a non-negative number." };
    }
    if (
      fields.capacity !== undefined &&
      (!Number.isSafeInteger(fields.capacity) || Number(fields.capacity) < 1)
    ) {
      return { error: "capacity must be a positive integer." };
    }

    if (!partial && (fields.price === undefined || fields.capacity === undefined)) {
      return { error: "Provide seatSections or a legacy price and capacity." };
    }
    if (
      !partial &&
      typeof fields.capacity === "number" &&
      typeof fields.price === "number"
    ) {
      fields.seatSections = [
        { name: "VIP", order: 1, capacity: 0, price: fields.price },
        { name: "Front Row", order: 2, capacity: 0, price: fields.price },
        {
          name: "General",
          order: 3,
          capacity: fields.capacity,
          price: fields.price,
        },
      ];
    }
  }
  return { fields };
}

router.get("/", async (_request, response) => {
  const result = await pool.query(
    `SELECT e.id, e.title, e.description, e.location, e.starts_at, e.price,
            e.capacity, e.created_at, e.updated_at,
            COALESCE((
              SELECT JSON_AGG(
                JSON_BUILD_OBJECT(
                  'name', s.section_name,
                  'capacity', s.capacity,
                  'price', s.price
                ) ORDER BY s.section_order
              )
              FROM event_seat_sections s
              WHERE s.event_id = e.id
            ), '[]'::json) AS seat_sections
     FROM events e
     ORDER BY e.starts_at ASC`
  );
  response.json({ events: result.rows });
});

router.get("/:id/seats", async (request, response) => {
  const id = parseId(request.params.id);
  if (id === null) {
    response.status(400).json({ message: "Invalid event ID." });
    return;
  }
  const availability = await getSeatAvailability(id);
  if (!availability) {
    response.status(404).json({ message: "Event not found." });
    return;
  }
  response.json(availability);
});

router.get("/:id", async (request, response) => {
  const id = parseId(request.params.id);
  if (id === null) {
    response.status(400).json({ message: "Invalid event ID." });
    return;
  }
  const result = await pool.query(
    `SELECT e.id, e.title, e.description, e.location, e.starts_at, e.price,
            e.capacity, e.created_at, e.updated_at,
            COALESCE((
              SELECT JSON_AGG(
                JSON_BUILD_OBJECT(
                  'name', s.section_name,
                  'capacity', s.capacity,
                  'price', s.price
                ) ORDER BY s.section_order
              )
              FROM event_seat_sections s
              WHERE s.event_id = e.id
            ), '[]'::json) AS seat_sections
     FROM events e
     WHERE e.id = $1`,
    [id]
  );
  if (!result.rowCount) {
    response.status(404).json({ message: "Event not found." });
    return;
  }
  response.json({ event: result.rows[0] });
});

router.post("/", requireAuth, requireAdmin, async (request: AuthenticatedRequest, response) => {
  const parsed = parseEvent(request.body ?? {});
  if (parsed.error) {
    response.status(400).json({ message: parsed.error });
    return;
  }
  const event = parsed.fields!;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO events (title, description, location, starts_at, price, capacity)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, title, description, location, starts_at, price, capacity,
                 created_at, updated_at`,
      [
        (event.title as string).trim(),
        event.description,
        (event.location as string).trim(),
        event.startsAt,
        event.price,
        event.capacity,
      ]
    );
    const createdEvent = result.rows[0];
    await replaceSeatSections(client, Number(createdEvent.id), event.seatSections as SeatSection[]);
    await client.query("COMMIT");
    const seatSections = await getSeatSections(Number(createdEvent.id));
    await publishSeatAvailability(Number(createdEvent.id));
    response.status(201).json({
      event: { ...createdEvent, seat_sections: seatSections },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.put("/:id", requireAuth, requireAdmin, async (request, response) => {
  const id = parseId(request.params.id);
  if (id === null) {
    response.status(400).json({ message: "Invalid event ID." });
    return;
  }
  const parsed = parseEvent(request.body ?? {});
  if (parsed.error) {
    response.status(400).json({ message: parsed.error });
    return;
  }
  const event = parsed.fields!;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE events
       SET title = $2, description = $3, location = $4, starts_at = $5,
           price = $6, capacity = $7, updated_at = NOW()
       WHERE id = $1
         AND $7 >= COALESCE((
           SELECT MAX(seat_number) FROM booking_seats
           WHERE event_id = $1
         ), 0)
       RETURNING id, title, description, location, starts_at, price, capacity,
                 created_at, updated_at`,
      [
        id,
        (event.title as string).trim(),
        event.description,
        (event.location as string).trim(),
        event.startsAt,
        event.price,
        event.capacity,
      ]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      const exists = await pool.query("SELECT 1 FROM events WHERE id = $1", [id]);
      response.status(exists.rowCount ? 409 : 404).json({
        message: exists.rowCount
          ? "Capacity cannot be lower than an already booked seat."
          : "Event not found.",
      });
      return;
    }
    await replaceSeatSections(
      client,
      id,
      event.seatSections as SeatSection[]
    );
    await client.query("COMMIT");
    const seatSections = await getSeatSections(id);
    await publishSeatAvailability(id);
    response.json({ event: { ...result.rows[0], seat_sections: seatSections } });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.patch("/:id", requireAuth, requireAdmin, async (request, response) => {
  const id = parseId(request.params.id);
  if (id === null) {
    response.status(400).json({ message: "Invalid event ID." });
    return;
  }
  const parsed = parseEvent(request.body ?? {}, true);
  if (parsed.error) {
    response.status(400).json({ message: parsed.error });
    return;
  }
  if (!Object.keys(parsed.fields ?? {}).length) {
    response.status(400).json({ message: "Provide at least one event field to update." });
    return;
  }
  const event = parsed.fields!;
  if (
    event.seatSections === undefined &&
    (event.price !== undefined || event.capacity !== undefined)
  ) {
    const existingSections = await getSeatSections(id);
    const hasTieredSeats = existingSections.some(
      (section) => section.name !== "General" && Number(section.capacity) > 0
    );
    if (hasTieredSeats) {
      response.status(400).json({
        message: "Provide seatSections when changing price or capacity on a tiered event.",
      });
      return;
    }
    if (event.capacity !== undefined || event.price !== undefined) {
      const general = existingSections.find(
        (section) => section.name === "General"
      );
      event.seatSections = [
        { name: "VIP", order: 1, capacity: 0, price: Number(event.price ?? general?.price ?? 0) },
        { name: "Front Row", order: 2, capacity: 0, price: Number(event.price ?? general?.price ?? 0) },
        {
          name: "General",
          order: 3,
          capacity: Number(event.capacity ?? general?.capacity ?? 0),
          price: Number(event.price ?? general?.price ?? 0),
        },
      ];
    }
  }
  if (event.seatSections !== undefined) {
    event.capacity = (event.seatSections as SeatSection[]).reduce(
      (sum, section) => sum + section.capacity,
      0
    );
    event.price = (event.seatSections as SeatSection[]).find(
      (section) => section.name === "General"
    )!.price;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE events SET
         title = COALESCE($2, title),
         description = COALESCE($3, description),
         location = COALESCE($4, location),
         starts_at = COALESCE($5, starts_at),
         price = COALESCE($6, price),
         capacity = COALESCE($7, capacity),
         updated_at = NOW()
       WHERE id = $1
         AND COALESCE($7, capacity) >= COALESCE((
           SELECT MAX(seat_number) FROM booking_seats
           WHERE event_id = $1
         ), 0)
       RETURNING id, title, description, location, starts_at, price, capacity,
                 created_at, updated_at`,
      [
        id,
        event.title === undefined ? null : (event.title as string).trim(),
        event.description ?? null,
        event.location === undefined ? null : (event.location as string).trim(),
        event.startsAt ?? null,
        event.price ?? null,
        event.capacity ?? null,
      ]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      const exists = await pool.query("SELECT 1 FROM events WHERE id = $1", [id]);
      response.status(exists.rowCount ? 409 : 404).json({
        message: exists.rowCount
          ? "Capacity cannot be lower than an already booked seat."
          : "Event not found.",
      });
      return;
    }
    if (event.seatSections !== undefined) {
      await replaceSeatSections(
        client,
        id,
        event.seatSections as SeatSection[]
      );
    }
    await client.query("COMMIT");
    const seatSections = await getSeatSections(id);
    await publishSeatAvailability(id);
    response.json({ event: { ...result.rows[0], seat_sections: seatSections } });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.delete("/:id", requireAuth, requireAdmin, async (request, response) => {
  const id = parseId(request.params.id);
  if (id === null) {
    response.status(400).json({ message: "Invalid event ID." });
    return;
  }
  try {
    const result = await pool.query("DELETE FROM events WHERE id = $1", [id]);
    if (!result.rowCount) {
      response.status(404).json({ message: "Event not found." });
      return;
    }
    publishEventDeleted(id);
    response.status(204).end();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23503"
    ) {
      response.status(409).json({ message: "Events with bookings cannot be deleted." });
      return;
    }
    throw error;
  }
});

export default router;
