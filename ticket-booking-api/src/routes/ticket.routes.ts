import { Router } from "express";
import pool from "../db";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth.middleware";

const router = Router();
router.use(requireAuth);

router.get("/", async (request: AuthenticatedRequest, response) => {
  const isAdmin = request.user!.role === "admin";
  const result = await pool.query(
    `SELECT t.id, t.booking_id, b.event_id, b.user_id, u.username,
            t.title, t.location, t.date, t.time,
            t.status, t.status_style, t.code,
            COALESCE(
              ARRAY_AGG(bs.seat_number ORDER BY bs.seat_number)
                FILTER (WHERE bs.seat_number IS NOT NULL),
              '{}'
            ) AS seats,
            COALESCE(
              JSON_AGG(
                JSON_BUILD_OBJECT(
                  'seatNumber', bs.seat_number,
                  'section', bs.section_name,
                  'price', bs.unit_price
                ) ORDER BY bs.seat_number
              ) FILTER (WHERE bs.seat_number IS NOT NULL),
              '[]'::json
            ) AS seat_details
     FROM tickets t
     JOIN bookings b ON b.id = t.booking_id
     JOIN users u ON u.id = b.user_id
     LEFT JOIN booking_seats bs ON bs.booking_id = b.id
     ${isAdmin ? "" : "WHERE b.user_id = $1"}
     GROUP BY t.id, b.id, u.id
     ORDER BY t.date ASC, t.time ASC`,
    isAdmin ? [] : [request.user!.id]
  );
  response.json({ tickets: result.rows });
});

export default router;
