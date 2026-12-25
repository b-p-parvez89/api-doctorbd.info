import "dotenv/config";
import { connectDB } from "../config/db.js";
import Doctor from "../models/Doctor.js";
import Hospital from "../models/Hospital.js";
import { uniqueSlug } from "./slug.js";

async function migrate(Model, select, suffixFields) {
  const profiles = await Model.find({
    englishName: { $type: "string", $ne: "" },
    slugVersion: { $ne: 2 },
  }).select(select).sort({ _id: 1 });

  for (const profile of profiles) {
    const previousSlugs = new Set(profile.previousSlugs || []);
      const nextSlug = await uniqueSlug(
      Model,
      profile.englishName,
      suffixFields.map((field) => profile[field]).filter(Boolean),
      profile._id,
    );
      if (profile.slug && profile.slug !== nextSlug) {
        previousSlugs.add(profile.slug);
      }
      profile.slug = nextSlug;
    profile.previousSlugs = [...previousSlugs].filter(Boolean);
    profile.slugVersion = 2;
    await profile.save();
  }

  return profiles.length;
}

try {
  await connectDB();
  const doctors = await migrate(
    Doctor,
    "_id englishName slug previousSlugs slugVersion specialty city",
    ["specialty", "city"],
  );
  const hospitals = await migrate(
    Hospital,
    "_id englishName slug previousSlugs slugVersion city",
    ["city"],
  );
  console.log(`Migrated slugs for ${doctors} doctors and ${hospitals} hospitals.`);
  process.exitCode = 0;
} catch (error) {
  console.error("SEO slug migration failed:", error);
  process.exitCode = 1;
} finally {
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
}
