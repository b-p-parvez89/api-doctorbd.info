import mongoose from "mongoose";
import { DISTRICT_UPAZILAS } from "../data/bangladeshUpazilas.mjs";

const schema = new mongoose.Schema(
  {
    vehicleNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 32,
      unique: true,
    },
    ambulanceImage: { type: String, required: true },
    drivingLicenseImage: { type: String, required: true, select: false },
    ownerName: { type: String, required: true, trim: true, maxlength: 120 },
    ownerPhone: { type: String, required: true, trim: true, maxlength: 24 },
    driverName: { type: String, required: true, trim: true, maxlength: 120 },
    driverPhone: { type: String, required: true, trim: true, maxlength: 24 },
    district: {
      type: String,
      required: true,
      enum: Object.keys(DISTRICT_UPAZILAS),
    },
    upazila: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator(value) {
          return DISTRICT_UPAZILAS[this.district]?.includes(value) || false;
        },
        message: "Choose an upazila from the selected district.",
      },
    },
    address: { type: String, trim: true, default: "", maxlength: 500 },
    verificationStatus: {
      type: String,
      enum: ["PENDING", "VERIFIED", "REJECTED", "SUSPENDED"],
      default: "PENDING",
      index: true,
    },
    rejectionReason: { type: String, trim: true, default: "", maxlength: 500 },
  },
  { timestamps: true },
);

schema.index({ verificationStatus: 1, district: 1, upazila: 1, createdAt: -1 });

export default mongoose.model("Ambulance", schema);
