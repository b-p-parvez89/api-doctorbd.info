import mongoose from "mongoose";
import Appointment from "../models/Appointment.js";
import Call from "../models/Call.js";
import ChatMessage from "../models/ChatMessage.js";
import ContactMessage from "../models/ContactMessage.js";
import Doctor from "../models/Doctor.js";
import Hospital from "../models/Hospital.js";
import HospitalInvite from "../models/HospitalInvite.js";
import Notification from "../models/Notification.js";
import Payment from "../models/Payment.js";
import Prescription from "../models/Prescription.js";
import Schedule from "../models/Schedule.js";
import User from "../models/User.js";

export async function permanentlyDeleteEntities({ userId, doctorId, hospitalId }) {
  if (!userId && !doctorId && !hospitalId) {
    throw new Error("At least one entity identifier is required for permanent deletion.");
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const user = userId ? await User.findById(userId).session(session) : null;
      const doctor = doctorId
        ? await Doctor.findById(doctorId).session(session)
        : userId
          ? await Doctor.findOne({ user: userId }).session(session)
          : null;
      const hospital = hospitalId
        ? await Hospital.findById(hospitalId).session(session)
        : userId
          ? await Hospital.findOne({ user: userId }).session(session)
          : null;

      const targetUserId = userId || doctor?.user || hospital?.user;
      const userIds = targetUserId ? [targetUserId] : [];
      const doctorIds = doctor?._id ? [doctor._id] : [];
      const hospitalIds = hospital?._id ? [hospital._id] : [];
      const linkedHospitalIds = [
        ...new Set([
          ...(doctor?.hospitals || []).map(String),
          ...(doctor?.chamberHospital ? [String(doctor.chamberHospital)] : []),
        ]),
      ].map((id) => new mongoose.Types.ObjectId(id));

      const appointmentClauses = [];
      if (userIds.length) appointmentClauses.push({ patient: { $in: userIds } });
      if (doctorIds.length) appointmentClauses.push({ doctor: { $in: doctorIds } });
      if (hospitalIds.length) appointmentClauses.push({ hospital: { $in: hospitalIds } });

      const appointmentIds = appointmentClauses.length
        ? (await Appointment.find({ $or: appointmentClauses })
          .select("_id")
          .session(session))
          .map((appointment) => appointment._id)
        : [];
      const callClauses = userIds.length
        ? [{ doctor: { $in: userIds } }, { patient: { $in: userIds } }]
        : [];
      const callIds = callClauses.length
        ? (await Call.find({ $or: callClauses }).select("_id").session(session))
          .map((call) => call._id)
        : [];
      const prescriptionClauses = [];
      if (userIds.length) prescriptionClauses.push({ patient: { $in: userIds } });
      if (doctorIds.length) prescriptionClauses.push({ doctor: { $in: doctorIds } });
      if (appointmentIds.length) prescriptionClauses.push({ appointment: { $in: appointmentIds } });
      const prescriptionIds = prescriptionClauses.length
        ? (await Prescription.find({ $or: prescriptionClauses }).select("_id").session(session))
          .map((prescription) => prescription._id)
        : [];
      const relatedIds = [
        ...userIds,
        ...doctorIds,
        ...hospitalIds,
        ...appointmentIds,
        ...callIds,
        ...prescriptionIds,
      ];

      if (appointmentClauses.length) {
        await Appointment.deleteMany({ $or: appointmentClauses }, { session });
      }
      if (userIds.length) {
        await ChatMessage.deleteMany(
          { $or: [{ sender: { $in: userIds } }, { recipient: { $in: userIds } }] },
          { session },
        );
        if (callClauses.length) await Call.deleteMany({ $or: callClauses }, { session });
        await ContactMessage.deleteMany({ sender: { $in: userIds } }, { session });
        await HospitalInvite.deleteMany({ createdBy: { $in: userIds } }, { session });
      }
      if (doctorIds.length) {
        await Schedule.deleteMany({ doctor: { $in: doctorIds } }, { session });
      }
      if (prescriptionClauses.length) {
        await Prescription.deleteMany({ $or: prescriptionClauses }, { session });
      }
      if (hospitalIds.length) {
        await Payment.deleteMany({ hospital: { $in: hospitalIds } }, { session });
        await Doctor.updateMany(
          { _id: { $nin: doctorIds }, hospitals: { $in: hospitalIds } },
          { $pull: { hospitals: { $in: hospitalIds } } },
          { session },
        );
        await Doctor.updateMany(
          { _id: { $nin: doctorIds }, chamberHospital: { $in: hospitalIds } },
          { $unset: { chamberHospital: "" } },
          { session },
        );
      }
      if (relatedIds.length) {
        const notificationClauses = [{ relatedId: { $in: relatedIds } }];
        if (userIds.length) notificationClauses.push({ recipient: { $in: userIds } });
        await Notification.deleteMany({ $or: notificationClauses }, { session });
      }

      if (doctorIds.length) {
        await Doctor.deleteMany({ _id: { $in: doctorIds } }, { session });
      }
      if (hospitalIds.length) {
        await Hospital.deleteMany({ _id: { $in: hospitalIds } }, { session });
      }
      if (userIds.length) {
        await User.deleteMany({ _id: { $in: userIds } }, { session });
      }

      for (const linkedHospitalId of linkedHospitalIds) {
        if (hospitalIds.some((id) => id.equals(linkedHospitalId))) continue;
        const doctorCount = await Doctor.countDocuments({ hospitals: linkedHospitalId }).session(session);
        await Hospital.updateOne(
          { _id: linkedHospitalId },
          { $set: { doctors: doctorCount } },
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }
}
