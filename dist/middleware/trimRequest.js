"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trimRequest = trimRequest;
const trimValues_1 = require("../utils/trimValues");
function trimStringRecord(record) {
    for (const key of Object.keys(record)) {
        const value = record[key];
        if (typeof value === "string") {
            record[key] = value.trim();
        }
    }
}
/** Trim whitespace from body, route params, and query strings before handlers run. */
function trimRequest(req, _res, next) {
    if (req.body && typeof req.body === "object") {
        req.body = (0, trimValues_1.trimDeep)(req.body);
    }
    trimStringRecord(req.params);
    trimStringRecord(req.query);
    next();
}
