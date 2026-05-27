import { Request, Response } from "express";
import * as sessionRepo from "../repositories/session.repository";
import * as sessionService from "../services/session.service";

export async function listByCampaign(req: Request, res: Response) {
  const rows = await sessionRepo.listSessionsByCampaign(req.params.eacId);
  return res.json(rows);
}

export async function create(req: Request, res: Response) {
  try {
    const session = await sessionService.addSession({ ...req.body, eacId: req.params.eacId });
    return res.status(201).json(session);
  } catch (error: any) {
    return res.status(400).json({ message: error.message });
  }
}

export async function update(req: Request, res: Response) {
  const row = await sessionRepo.updateSession(req.params.sessionId, req.body);
  if (!row) return res.status(404).json({ message: "Session not found" });
  return res.json(row);
}

export async function remove(req: Request, res: Response) {
  const row = await sessionRepo.archiveSession(req.params.sessionId);
  if (!row) return res.status(404).json({ message: "Session not found" });
  return res.json(row);
}