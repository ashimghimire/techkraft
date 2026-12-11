const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "Ticket Booking API",
    version: "1.0.0",
    description:
      "REST API for authentication, event management, bookings, and seat availability.",
  },
  servers: [{ url: "http://localhost:5000", description: "Local API server" }],
  tags: [
    { name: "Health" },
    { name: "Authentication" },
    { name: "Events" },
    { name: "Bookings" },
  ],
  paths: {
    "/api/health": {
      get: {
        tags: ["Health"],
        summary: "Check API health",
        responses: {
          "200": {
            description: "API is running",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { status: { type: "string", example: "ok" } },
                },
              },
            },
          },
        },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Register a customer account",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/Credentials" } } },
        },
        responses: {
          "201": { description: "Account created; returns user and JWT" },
          "400": { description: "Invalid username or password" },
          "409": { description: "Username already exists" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Log in",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/Credentials" } } },
        },
        responses: {
          "200": { description: "Login successful; returns user and JWT" },
          "400": { description: "Username and password are required" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/api/login": {
      post: {
        tags: ["Authentication"],
        summary: "Login alias for the web client",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/Credentials" } } },
        },
        responses: {
          "200": { description: "Login successful; returns user and JWT" },
          "400": { description: "Username and password are required" },
          "401": { description: "Invalid credentials" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Get the current user",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Current user" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "User not found" },
        },
      },
      patch: {
        tags: ["Authentication"],
        summary: "Update current username and/or password",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  username: { type: "string", minLength: 3, maxLength: 50 },
                  password: { type: "string", minLength: 8 },
                },
                minProperties: 1,
              },
            },
          },
        },
        responses: {
          "200": { description: "Account updated" },
          "400": { description: "Invalid update" },
          "401": { description: "Authentication required or token invalid" },
          "409": { description: "Username already exists" },
        },
      },
      delete: {
        tags: ["Authentication"],
        summary: "Delete the current account",
        security: [{ bearerAuth: [] }],
        responses: {
          "204": { description: "Account deleted" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "User not found" },
        },
      },
    },
    "/api/events": {
      get: {
        tags: ["Events"],
        summary: "List events",
        responses: {
          "200": {
            description: "Events ordered by start time",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    events: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Event" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["Events"],
        summary: "Create an event (administrator only)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/EventInput" } } },
        },
        responses: {
          "201": { description: "Event created" },
          "400": { description: "Invalid event data" },
          "401": { description: "Authentication required or token invalid" },
          "403": { description: "Administrator access required" },
        },
      },
    },
    "/api/events/{id}": {
      parameters: [{ $ref: "#/components/parameters/id" }],
      get: {
        tags: ["Events"],
        summary: "Get an event",
        responses: {
          "200": { description: "Event details" },
          "400": { description: "Invalid event ID" },
          "404": { description: "Event not found" },
        },
      },
      put: {
        tags: ["Events"],
        summary: "Replace an event (administrator only)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/EventInput" } } },
        },
        responses: {
          "200": { description: "Event updated" },
          "400": { description: "Invalid event data" },
          "401": { description: "Authentication required or token invalid" },
          "403": { description: "Administrator access required" },
          "404": { description: "Event not found" },
          "409": { description: "Capacity cannot be lower than an already booked seat" },
        },
      },
      patch: {
        tags: ["Events"],
        summary: "Update event fields (administrator only)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/EventPatch" } } },
        },
        responses: {
          "200": { description: "Event updated" },
          "400": { description: "Invalid event data" },
          "401": { description: "Authentication required or token invalid" },
          "403": { description: "Administrator access required" },
          "404": { description: "Event not found" },
          "409": { description: "Capacity cannot be lower than an already booked seat" },
        },
      },
      delete: {
        tags: ["Events"],
        summary: "Delete an event (administrator only)",
        security: [{ bearerAuth: [] }],
        responses: {
          "204": { description: "Event deleted" },
          "400": { description: "Invalid event ID" },
          "401": { description: "Authentication required or token invalid" },
          "403": { description: "Administrator access required" },
          "404": { description: "Event not found" },
          "409": { description: "Event has bookings and cannot be deleted" },
        },
      },
    },
    "/api/events/{id}/seats": {
      parameters: [{ $ref: "#/components/parameters/id" }],
      get: {
        tags: ["Events"],
        summary: "Get the booked and available seats for an event",
        responses: {
          "200": {
            description: "Seat availability",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SeatAvailability" },
              },
            },
          },
          "400": { description: "Invalid event ID" },
          "404": { description: "Event not found" },
        },
      },
    },
    "/api/bookings": {
      get: {
        tags: ["Bookings"],
        summary: "List bookings for the current user",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "User's bookings" },
          "401": { description: "Authentication required or token invalid" },
        },
      },
      post: {
        tags: ["Bookings"],
        summary: "Book seats for an event",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: false,
            description:
              "Unique key per booking attempt. A repeated key and payload replays the original response for 24 hours.",
            schema: { type: "string", minLength: 1, maxLength: 200 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["eventId", "seats"],
                properties: {
                  eventId: { type: "integer", minimum: 1 },
                  seats: {
                    type: "array",
                    minItems: 1,
                    uniqueItems: true,
                    items: { type: "integer", minimum: 1 },
                  },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Booking created" },
          "400": { description: "Invalid event or seat selection" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "Event not found" },
          "409": {
            description:
              "One or more selected seats are booked, the key was reused with a different payload, or a request with this key is still processing",
          },
        },
      },
    },
    "/api/bookings/{id}": {
      parameters: [{ $ref: "#/components/parameters/id" }],
      get: {
        tags: ["Bookings"],
        summary: "Get one of the current user's bookings",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": { description: "Booking details" },
          "400": { description: "Invalid booking ID" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "Booking not found" },
        },
      },
      put: {
        tags: ["Bookings"],
        summary: "Change the event or seats for a booking",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["eventId", "seats"],
                properties: {
                  eventId: { type: "integer", minimum: 1 },
                  seats: {
                    type: "array",
                    minItems: 1,
                    uniqueItems: true,
                    items: { type: "integer", minimum: 1 },
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Booking updated" },
          "400": { description: "Invalid event or seat selection" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "Booking or event not found" },
          "409": { description: "Seat is booked or booking is cancelled" },
        },
      },
      delete: {
        tags: ["Bookings"],
        summary: "Cancel one of the current user's bookings",
        security: [{ bearerAuth: [] }],
        responses: {
          "204": { description: "Booking cancelled and seats released" },
          "400": { description: "Invalid booking ID" },
          "401": { description: "Authentication required or token invalid" },
          "404": { description: "Active booking not found" },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    parameters: {
      id: {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "integer", minimum: 1 },
      },
    },
    schemas: {
      Credentials: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string", minLength: 3, maxLength: 50, example: "alex" },
          password: {
            type: "string",
            minLength: 8,
            description: "At least 8 characters, including uppercase, lowercase, and a number.",
            example: "StrongPass1",
          },
        },
      },
      EventInput: {
        type: "object",
        required: ["title", "description", "location", "startsAt", "seatSections"],
        properties: {
          title: { type: "string", example: "The Midnight Express" },
          description: { type: "string", example: "Evening service" },
          location: { type: "string", example: "Central Station" },
          startsAt: { type: "string", format: "date-time", example: "2027-02-24T22:30:00Z" },
          price: {
            type: "number",
            minimum: 0,
            description: "Legacy single price; seatSections is preferred.",
          },
          capacity: {
            type: "integer",
            minimum: 1,
            description: "Legacy single capacity; seatSections is preferred.",
          },
          seatSections: {
            type: "array",
            minItems: 3,
            maxItems: 3,
            description:
              "Capacities and prices for VIP, Front Row, and General. Seat numbers are assigned in this order.",
            items: {
              type: "object",
              required: ["name", "capacity", "price"],
              properties: {
                name: {
                  type: "string",
                  enum: ["VIP", "Front Row", "General"],
                },
                capacity: { type: "integer", minimum: 0 },
                price: { type: "number", minimum: 0 },
              },
            },
            example: [
              { name: "VIP", capacity: 4, price: 75 },
              { name: "Front Row", capacity: 6, price: 50 },
              { name: "General", capacity: 20, price: 25 },
            ],
          },
        },
      },
      EventPatch: {
        type: "object",
        minProperties: 1,
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          location: { type: "string" },
          startsAt: { type: "string", format: "date-time" },
          price: { type: "number", minimum: 0 },
          capacity: { type: "integer", minimum: 1 },
          seatSections: {
            type: "array",
            minItems: 3,
            maxItems: 3,
            items: {
              type: "object",
              required: ["name", "capacity", "price"],
              properties: {
                name: {
                  type: "string",
                  enum: ["VIP", "Front Row", "General"],
                },
                capacity: { type: "integer", minimum: 0 },
                price: { type: "number", minimum: 0 },
              },
            },
          },
        },
      },
      Event: {
        allOf: [
          { $ref: "#/components/schemas/EventInput" },
          {
            type: "object",
            required: ["id"],
            properties: { id: { type: "integer", readOnly: true } },
          },
        ],
      },
      SeatAvailability: {
        type: "object",
        required: ["eventId", "capacity", "bookedSeats", "availableSeats"],
        properties: {
          eventId: { type: "integer", example: 1 },
          capacity: { type: "integer", example: 15 },
          bookedSeats: { type: "array", items: { type: "integer" }, example: [2, 5] },
          availableSeats: {
            type: "array",
            items: { type: "integer" },
            example: [1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
          },
          seatSections: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                capacity: { type: "integer" },
                price: { type: "number" },
                startSeat: { type: "integer" },
                endSeat: { type: "integer" },
              },
            },
          },
        },
      },
    },
  },
};

export default swaggerSpec;
