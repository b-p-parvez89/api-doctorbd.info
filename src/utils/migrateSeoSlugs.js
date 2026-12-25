import "dotenv/config";
import { connectDB } from "../config/db.js";
import Doctor from "../models/Doctor.js";
import Hospital from "../models/Hospital.js";
import { uniqueSlug } from "./slug.js";

async function migrate(Model, select, suffixFields, allowEnglishNameFallback = false) {
  const profiles = await Model.find({
    slugVersion: { $ne: 2 },
  }).select(`${select} +seoSlugBackup`).sort({ _id: 1 });

  let migrated = 0;
  for (const profile of profiles) {
    const englishName = profile.englishName?.trim() ||
      (allowEnglishNameFallback &&
        /^[\x00-\x7F]+$/.test(profile.name || "") &&
        /[A-Za-z]/.test(profile.name || "")
        ? profile.name.trim()
        : "");
    if (!englishName) continue;

    const previousSlugs = new Set(profile.previousSlugs || []);
    const nextSlug = await uniqueSlug(
      Model,
      englishName,
      suffixFields.map((field) => profile[field]).filter(Boolean),
      profile._id,
    );
    profile.seoSlugBackup = {
      slug: profile.slug || null,
      previousSlugs: [...previousSlugs],
      slugVersion: profile.slugVersion || 0,
    };
    if (profile.slug && profile.slug !== nextSlug) {
      previousSlugs.add(profile.slug);
    }
    profile.slug = nextSlug;
    profile.previousSlugs = [...previousSlugs].filter(Boolean);
    profile.slugVersion = 2;
    await profile.save();
    migrated++;
  }

  return migrated;
}

async function rollback(Model) {
  const profiles = await Model.find({
    slugVersion: 2,
    seoSlugBackup: { $exists: true },
  }).select("_id slug previousSlugs slugVersion +seoSlugBackup");

  for (const profile of profiles) {
    const backup = profile.seoSlugBackup;
    const retainedAliases = new Set([
      ...(backup.previousSlugs || []),
      profile.slug,
    ].filter((slug) => slug && slug !== backup.slug));
    profile.slug = backup.slug || undefined;
    profile.previousSlugs = [...retainedAliases];
    profile.slugVersion = backup.slugVersion || 0;
    profile.seoSlugBackup = undefined;
    await profile.save();
  }

  return profiles.length;
}

try {
  await connectDB();
  const operation = process.argv.includes("--rollback") ? rollback : migrate;
  const doctors = await operation(
    Doctor,
    "_id name englishName slug previousSlugs slugVersion specialty city",
    ["specialty", "city"],
  );
  const hospitals = await operation(
    Hospital,
    "_id name englishName slug previousSlugs slugVersion city",
    ["city"],
    true,
  );
  const verb = process.argv.includes("--rollback") ? "Rolled back" : "Migrated";
  console.log(`${verb} slugs for ${doctors} doctors and ${hospitals} hospitals.`);
  process.exitCode = 0;
} catch (error) {
  console.error("SEO slug migration failed:", error);
  process.exitCode = 1;
} finally {
  const mongoose = await import("mongoose");
  await mongoose.default.disconnect();
}
