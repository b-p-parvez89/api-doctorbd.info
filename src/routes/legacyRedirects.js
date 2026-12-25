import { Router } from "express";
import mongoose from "mongoose";
import Doctor from "../models/Doctor.js";
import Hospital from "../models/Hospital.js";

const router = Router();
const SITE_URL = "https://doctorbd.info";

async function redirectProfile(Model, type, identifier, res) {
  const alternatives = [
    { slug: identifier },
    { previousSlugs: identifier },
  ];
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    alternatives.push({ _id: identifier });
  }

  const profile = await Model.findOne({
    verified: true,
    $or: alternatives,
  }).select("slug");
  if (!profile?.slug) {
    return res.status(404).type("text/plain").send("Profile not found");
  }

  return res.redirect(301, `${SITE_URL}/${type}/${profile.slug}`);
}

router.get("/legacy/doctor/:identifier", (req, res) =>
  redirectProfile(Doctor, "doctors", req.params.identifier, res),
);

router.get("/legacy/hospital/:identifier", (req, res) =>
  redirectProfile(Hospital, "hospitals", req.params.identifier, res),
);

export default router;
