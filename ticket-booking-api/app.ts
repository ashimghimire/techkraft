import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";

import authRoutes, { loginHandler } from "./src/routes/auth.routes";
import eventRoutes from "./src/routes/event.routes";
import bookingRoutes from "./src/routes/booking.routes";
import ticketRoutes from "./src/routes/ticket.routes";
import swaggerSpec from "./src/swagger";

const app = express();

app.get("/api-docs/openapi.json", (_request, response) => {
  response.json(swaggerSpec);
});
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use(helmet());
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});
app.use("/api/auth", authRoutes);
app.post("/api/login", loginHandler);
app.use("/api/events", eventRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/tickets", ticketRoutes);

app.use((_request, response) => {
  response.status(404).json({ message: "Route not found." });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error("API request failed:", error);
  response.status(500).json({ message: "Internal server error." });
});

export default app;