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
exports.enroll = enroll;
exports.getById = getById;
exports.listByPatient = listByPatient;
exports.update = update;
exports.remove = remove;
exports.bulkEnroll = bulkEnroll;
const eacService = __importStar(require("../services/eac.service"));
const eacRepo = __importStar(require("../repositories/eac.repository"));
async function enroll(req, res) {
    try {
        const result = await eacService.enrollIfEligible(req.params.patientUuid, String(req.body.createdBy || "system"));
        return res.status(200).json(result);
    }
    catch (error) {
        return res.status(400).json({ message: error.message });
    }
}
async function getById(req, res) {
    const data = await eacService.getCampaignDetails(req.params.eacId);
    if (!data)
        return res.status(404).json({ message: "Campaign not found" });
    return res.json(data);
}
async function listByPatient(req, res) {
    const rows = await eacRepo.listCampaignsByPatient(req.params.patientUuid);
    return res.json(rows);
}
async function update(req, res) {
    const row = await eacRepo.updateCampaign(req.params.eacId, req.body);
    if (!row)
        return res.status(404).json({ message: "Campaign not found" });
    return res.json(row);
}
async function remove(req, res) {
    const row = await eacRepo.archiveCampaign(req.params.eacId, String(req.body.modifiedBy || "system"));
    if (!row)
        return res.status(404).json({ message: "Campaign not found" });
    return res.json(row);
}
async function bulkEnroll(req, res) {
    try {
        const { rvl, rvl_date, rep_vl, rep_vl_date, ...rest } = req.body;
        const result = await eacService.bulkEnrollCampaign({
            ...rest,
            rvl: rvl === "" || rvl === undefined || rvl === 0 ? null : rvl,
            rvl_date: rvl_date === "" || rvl_date === undefined ? null : rvl_date,
            rep_vl: rep_vl === "" || rep_vl === undefined ? null : rep_vl,
            rep_vl_date: rep_vl_date === "" || rep_vl_date === undefined ? null : rep_vl_date,
        });
        return res.status(201).json(result);
    }
    catch (error) {
        return res.status(400).json({ message: error.message });
    }
}
