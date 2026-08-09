import express from "express";
import eacRoutes from "./routes/eac.routes";
import sessionRoutes from "./routes/session.routes";
import { errorHandler } from "./middleware/errorHandler";
import { trimRequest } from "./middleware/trimRequest";

const app = express();
app.use(express.json());
app.use(trimRequest);
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/eac", eacRoutes);
app.use("/api/eac/sessions", sessionRoutes);
app.use(errorHandler);

export default app;