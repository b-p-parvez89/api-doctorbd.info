import mongoose from "mongoose";
import Ambulance from "../models/Ambulance.js";
import {
  uploadBuffer,
  authenticatedImageUrl,
  deleteAuthenticatedImage,
} from "../utils/cloudinary.js";
import { DISTRICT_UPAZILAS } from "../data/bangladeshUpazilas.mjs";

const STATUSES = ["PENDING", "VERIFIED", "REJECTED", "SUSPENDED"];
const PUBLIC_FIELDS =
  "vehicleNumber ambulanceImage ownerName ownerPhone driverName driverPhone district upazila address verificationStatus createdAt updatedAt";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeDistrict = (value) =>
  Object.keys(DISTRICT_UPAZILAS).find(
    (district) => district.toLowerCase() === String(value || "").trim().toLowerCase(),
  );

function isBangladeshMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const local = digits.startsWith("880") ? `0${digits.slice(3)}` : digits;
  return /^01[3-9]\d{8}$/.test(local);
}

function validateRequiredText(body, field, label, maxLength) {
  const value = String(body[field] || "").trim();
  if (!value) return `${label} is required.`;
  if (value.length > maxLength) return `${label} is too long.`;
  return "";
}

function validateAmbulanceFields(body, { requireImages = false } = {}) {
  const requiredFields = [
    ["vehicleNumber", "Vehicle registration number", 32],
    ["ownerName", "Owner name", 120],
    ["ownerPhone", "Owner mobile number", 24],
    ["driverName", "Driver name", 120],
    ["driverPhone", "Driver mobile number", 24],
  ];
  for (const [field, label, maxLength] of requiredFields) {
    const error = validateRequiredText(body, field, label, maxLength);
    if (error) return error;
  }
  if (body.address && String(body.address).length > 500) {
    return "Full address is too long.";
  }
  if (!isBangladeshMobile(body.ownerPhone)) {
    return "Enter a valid Bangladesh mobile number for the owner.";
  }
  if (!isBangladeshMobile(body.driverPhone)) {
    return "Enter a valid Bangladesh mobile number for the driver.";
  }
  if (requireImages) return "";

  const district = normalizeDistrict(body.district);
  if (!district) return "Choose a valid district.";
  if (!DISTRICT_UPAZILAS[district]?.includes(String(body.upazila || "").trim())) {
    return "Choose an upazila from the selected district.";
  }
  return "";
}

function sendError(error, next) {
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    error.status = 400;
  }
  next(error);
}

async function uploadAmbulanceImage(file) {
  const result = await uploadBuffer(file.buffer, "doctorbd/ambulances");
  return result.secure_url;
}

async function uploadLicenseImage(file) {
  const result = await uploadBuffer(
    file.buffer,
    "doctorbd/ambulance-licenses",
    "image",
    undefined,
    "authenticated",
  );
  return result.public_id;
}

function adminPayload(record) {
  const item = record.toObject ? record.toObject() : record;
  if (item.drivingLicenseImage) {
    item.drivingLicenseImage = authenticatedImageUrl(item.drivingLicenseImage);
  }
  return item;
}

export async function register(req, res, next) {
  let uploadedLicenseId = "";
  try {
    const error = validateAmbulanceFields(req.body);
    if (error) return res.status(400).json({ message: error });
    const ambulanceImage = req.files?.ambulanceImage?.[0];
    const licenseImage = req.files?.drivingLicenseImage?.[0];
    if (!ambulanceImage || !licenseImage) {
      return res.status(400).json({
        message: "Ambulance and driving-license photos are required.",
      });
    }

    const vehicleImageUrl = await uploadAmbulanceImage(ambulanceImage);
    const licensePublicId = await uploadLicenseImage(licenseImage);
    uploadedLicenseId = licensePublicId;
    const ambulance = await Ambulance.create({
      ...req.body,
      vehicleNumber: String(req.body.vehicleNumber).trim().toUpperCase(),
      district: normalizeDistrict(req.body.district),
      ambulanceImage: vehicleImageUrl,
      drivingLicenseImage: licensePublicId,
      verificationStatus: "PENDING",
      rejectionReason: "",
    });
    uploadedLicenseId = "";

    res.status(201).json({
      message: "Registration received. It will appear publicly after admin verification.",
      verificationStatus: ambulance.verificationStatus,
    });
  } catch (error) {
    if (uploadedLicenseId) {
      try {
        await deleteAuthenticatedImage(uploadedLicenseId);
      } catch (cleanupError) {
        console.error("Failed to clean up an unlinked driving-license image:", cleanupError);
      }
    }
    sendError(error, next);
  }
}

export async function listPublic(req, res, next) {
  try {
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Math.min(Number.parseInt(req.query.limit || "24", 10), 100);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1) {
      return res.status(400).json({ message: "Page and limit must be positive numbers." });
    }

    const query = { verificationStatus: "VERIFIED" };
    if (req.query.district) {
      const district = normalizeDistrict(req.query.district);
      if (!district) return res.status(400).json({ message: "Choose a valid district." });
      query.district = district;
    }
    if (req.query.upazila) {
      const upazila = String(req.query.upazila).trim();
      if (
        query.district &&
        !DISTRICT_UPAZILAS[query.district]?.includes(upazila)
      ) {
        return res.status(400).json({ message: "Choose an upazila from the selected district." });
      }
      query.upazila = new RegExp(escapeRegex(upazila), "i");
    }
    if (req.query.vehicleNumber) {
      query.vehicleNumber = new RegExp(
        escapeRegex(String(req.query.vehicleNumber).trim()),
        "i",
      );
    }

    const [items, total] = await Promise.all([
      Ambulance.find(query)
        .select(PUBLIC_FIELDS)
        .sort({ district: 1, upazila: 1, vehicleNumber: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Ambulance.countDocuments(query),
    ]);
    res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (error) {
    sendError(error, next);
  }
}

export async function getPublic(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Ambulance not found." });
    }
    const ambulance = await Ambulance.findOne({
      _id: req.params.id,
      verificationStatus: "VERIFIED",
    })
      .select(PUBLIC_FIELDS)
      .lean();
    if (!ambulance) return res.status(404).json({ message: "Ambulance not found." });
    res.json({ ambulance });
  } catch (error) {
    sendError(error, next);
  }
}

export async function listAdmin(req, res, next) {
  try {
    const query = {};
    if (req.query.status && STATUSES.includes(req.query.status)) {
      query.verificationStatus = req.query.status;
    }
    if (req.query.search) {
      const search = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
      query.$or = [
        { vehicleNumber: search },
        { ownerName: search },
        { ownerPhone: search },
        { driverName: search },
        { driverPhone: search },
        { district: search },
        { upazila: search },
      ];
    }
    const records = await Ambulance.find(query)
      .select("+drivingLicenseImage")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ items: records.map(adminPayload) });
  } catch (error) {
    sendError(error, next);
  }
}

export async function updateAdmin(req, res, next) {
  let newLicenseId = "";
  let saved = false;
  try {
    const ambulance = await Ambulance.findById(req.params.id).select(
      "+drivingLicenseImage",
    );
    if (!ambulance) return res.status(404).json({ message: "Ambulance not found." });

    const fields = [
      "vehicleNumber",
      "ownerName",
      "ownerPhone",
      "driverName",
      "driverPhone",
      "district",
      "upazila",
      "address",
      "verificationStatus",
      "rejectionReason",
    ];
    for (const field of fields) {
      if (req.body[field] !== undefined) ambulance[field] = req.body[field];
    }
    if (req.body.district !== undefined) {
      ambulance.district = normalizeDistrict(req.body.district) || req.body.district;
    }
    if (req.body.vehicleNumber !== undefined) {
      ambulance.vehicleNumber = String(req.body.vehicleNumber).trim().toUpperCase();
    }
    if (req.body.verificationStatus !== undefined) {
      if (!STATUSES.includes(req.body.verificationStatus)) {
        return res.status(400).json({ message: "Choose a valid verification status." });
      }
      if (req.body.verificationStatus !== "REJECTED") ambulance.rejectionReason = "";
    }
    const error = validateAmbulanceFields({
      ...ambulance.toObject(),
      ...req.body,
      district: ambulance.district,
      upazila: ambulance.upazila,
    });
    if (error) return res.status(400).json({ message: error });
    if (
      ambulance.verificationStatus === "REJECTED" &&
      !String(ambulance.rejectionReason || "").trim()
    ) {
      return res.status(400).json({ message: "A rejection reason is required." });
    }

    const vehicleImage = req.files?.ambulanceImage?.[0];
    const licenseImage = req.files?.drivingLicenseImage?.[0];
    const previousLicenseId = ambulance.drivingLicenseImage;
    if (vehicleImage) ambulance.ambulanceImage = await uploadAmbulanceImage(vehicleImage);
    if (licenseImage) {
      newLicenseId = await uploadLicenseImage(licenseImage);
      ambulance.drivingLicenseImage = newLicenseId;
    }
    await ambulance.save();
    saved = true;
    if (
      licenseImage &&
      previousLicenseId &&
      previousLicenseId !== ambulance.drivingLicenseImage
    ) {
      try {
        await deleteAuthenticatedImage(previousLicenseId);
      } catch (cleanupError) {
        cleanupError.status = 502;
        cleanupError.message = "Ambulance saved, but the previous driving-license image could not be removed. Reload the record and contact support.";
        throw cleanupError;
      }
    }
    res.json({ ambulance: adminPayload(ambulance) });
  } catch (error) {
    if (newLicenseId && !saved) {
      try {
        await deleteAuthenticatedImage(newLicenseId);
      } catch (cleanupError) {
        console.error("Failed to clean up an unlinked replacement license image:", cleanupError);
      }
    }
    sendError(error, next);
  }
}

export async function deleteAdmin(req, res, next) {
  try {
    const ambulance = await Ambulance.findById(req.params.id).select(
      "+drivingLicenseImage",
    );
    if (!ambulance) return res.status(404).json({ message: "Ambulance not found." });
    await deleteAuthenticatedImage(ambulance.drivingLicenseImage);
    await ambulance.deleteOne();
    res.json({ message: "Ambulance deleted." });
  } catch (error) {
    sendError(error, next);
  }
}
