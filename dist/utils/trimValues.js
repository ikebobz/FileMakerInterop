"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trimDeep = trimDeep;
/** Recursively trim leading/trailing whitespace from all string values. */
function trimDeep(value) {
    if (typeof value === "string") {
        return value.trim();
    }
    if (Array.isArray(value)) {
        return value.map((item) => trimDeep(item));
    }
    if (value !== null && typeof value === "object") {
        const result = {};
        for (const [key, entry] of Object.entries(value)) {
            result[key] = trimDeep(entry);
        }
        return result;
    }
    return value;
}
