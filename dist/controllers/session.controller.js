"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.listByCampaign = listByCampaign;
exports.create = create;
exports.update = update;
exports.remove = remove;
const sessionRepo = __importStar(require("../repositories/session.repository"));
const sessionService = __importStar(require("../services/session.service"));
async function listByCampaign(req, res) {
    const rows = await sessionRepo.listSessionsByCampaign(req.params.eacId);
    return res.json(rows);
}
async function create(req, res) {
    try {
        const session = await sessionService.addSession({ ...req.body, eacId: req.params.eacId });
        return res.status(201).json(session);
    }
    catch (error) {
        return res.status(400).json({ message: error.message });
    }
}
async function update(req, res) {
    const row = await sessionRepo.updateSession(req.params.sessionId, req.body);
    if (!row)
        return res.status(404).json({ message: "Session not found" });
    return res.json(row);
}
async function remove(req, res) {
    const row = await sessionRepo.archiveSession(req.params.sessionId);
    if (!row)
        return res.status(404).json({ message: "Session not found" });
    return res.json(row);
}
