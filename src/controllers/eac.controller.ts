import { Request, Response } from "express";
import * as eacService from "../services/eac.service";
import * as eacRepo from "../repositories/eac.repository";

export async function enroll(req: Request, res: Response) {
  try {
    const result = await eacService.enrollIfEligible(
      req.params.patientUuid,
      String(req.body.createdBy || "system")
    );
    return res.status(200).json(result);
  } catch (error: any) {
    return res.status(400).json({ message: error.message });
  }
}

export async function getById(req: Request, res: Response) {
  const data = await eacService.getCampaignDetails(req.params.eacId);
  if (!data) return res.status(404).json({ message: "Campaign not found" });
  return res.json(data);
}

export async function listByPatient(req: Request, res: Response) {
  const rows = await eacRepo.listCampaignsByPatient(req.params.patientUuid);
  return res.json(rows);
}

export async function update(req: Request, res: Response) {
  const row = await eacRepo.updateCampaign(req.params.eacId, req.body);
  if (!row) return res.status(404).json({ message: "Campaign not found" });
  return res.json(row);
}

export async function remove(req: Request, res: Response) {
  const row = await eacRepo.archiveCampaign(
    req.params.eacId,
    String(req.body.modifiedBy || "system")
  );
  if (!row) return res.status(404).json({ message: "Campaign not found" });
  return res.json(row);
}

export async function bulkEnroll(req: Request, res: Response) {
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
  } catch (error: any) {
    return res.status(400).json({ message: error.message });
  }
}