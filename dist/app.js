"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const eac_routes_1 = __importDefault(require("./routes/eac.routes"));
const session_routes_1 = __importDefault(require("./routes/session.routes"));
const errorHandler_1 = require("./middleware/errorHandler");
const trimRequest_1 = require("./middleware/trimRequest");
const app = (0, express_1.default)();
app.use(express_1.default.json());
app.use(trimRequest_1.trimRequest);
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/eac", eac_routes_1.default);
app.use("/api/eac/sessions", session_routes_1.default);
app.use(errorHandler_1.errorHandler);
exports.default = app;
