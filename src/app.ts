import express from "express";
import eacRoutes from "./routes/eac.routes";
import sessionRoutes from "./routes/session.routes";
import pharmacyRoutes from "./routes/pharmacy.routes";
import enrollmentRoutes from "./routes/enrollment.routes";
import labRoutes from "./routes/lab.routes";
import { errorHandler } from "./middleware/errorHandler";
import { trimRequest } from "./middleware/trimRequest";

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(trimRequest);
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/eac", eacRoutes);
app.use("/api/eac/sessions", sessionRoutes);
app.use("/api/pharmacy", pharmacyRoutes);
app.use("/api/enrollment", enrollmentRoutes);
app.use("/api/lab", labRoutes);
app.use(errorHandler);

export default app;