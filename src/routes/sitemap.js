import express from "express";
import Doctor from "../models/Doctor.js";
import Hospital from "../models/Hospital.js";
import Ambulance from "../models/Ambulance.js";
import User from "../models/User.js";
import { slugify } from "../utils/slug.js";
import {
  ambulanceDistrictSlug,
  DISTRICT_UPAZILAS,
} from "../data/bangladeshUpazilas.mjs";

const router = express.Router();
const SITE_URL = "https://doctorbd.info";
const AMBULANCE_PAGE_SIZE = 24;

const escapeXml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

router.get("/sitemap.xml", async (req, res) => {
  try {
    const [doctors, hospitals, ambulances, bloodDonors] = await Promise.all([
      Doctor.find({ verified: true })
        .select("_id slug slugVersion specialty city updatedAt")
        .lean(),
      Hospital.find({ verified: true })
        .select("_id slug slugVersion city updatedAt")
        .lean(),
      Ambulance.find({ verificationStatus: "VERIFIED" })
        .select("_id district updatedAt")
        .lean(),
      User.find({
        role: "patient",
        active: true,
        phoneVerified: true,
        bloodDonor: true,
      })
        .select("_id updatedAt")
        .lean(),
    ]);
    const entries = new Map();
    const generatedAt = new Date().toISOString();
    const add = (path, lastmod = generatedAt, priority = "0.6") => {
      entries.set(path, { loc: `${SITE_URL}${path}`, lastmod, priority });
    };
    const latest = (profiles) =>
      profiles
        .map((profile) => profile.updatedAt)
        .filter(Boolean)
        .sort((a, b) => new Date(b) - new Date(a))[0] || generatedAt;

    add("/", generatedAt, "1.0");
    add("/doctors", latest(doctors), "0.9");
    add("/hospitals", latest(hospitals), "0.9");
    add("/ambulances", latest(ambulances), "0.9");
    add("/blood-donors", latest(bloodDonors), "0.8");
    add("/specialists", latest(doctors), "0.7");
    add("/cities", latest(doctors), "0.7");
    add("/about", generatedAt, "0.5");
    add("/contact", generatedAt, "0.5");
    add("/privacy", generatedAt, "0.3");
    add("/medical-disclaimer", generatedAt, "0.3");

    for (const district of Object.keys(DISTRICT_UPAZILAS)) {
      const districtProfiles = ambulances.filter((item) => item.district === district);
      add(
        `/ambulances/${ambulanceDistrictSlug(district)}`,
        latest(districtProfiles),
        "0.7",
      );
      const districtPages = Math.ceil(districtProfiles.length / AMBULANCE_PAGE_SIZE);
      for (let page = 2; page <= districtPages; page += 1) {
        add(
          `/ambulances/${ambulanceDistrictSlug(district)}/page/${page}`,
          latest(districtProfiles.slice(
            (page - 1) * AMBULANCE_PAGE_SIZE,
            page * AMBULANCE_PAGE_SIZE,
          )),
          "0.6",
        );
      }
    }

    const ambulancePages = Math.ceil(ambulances.length / AMBULANCE_PAGE_SIZE);
    for (let page = 2; page <= ambulancePages; page += 1) {
      add(
        `/ambulances/page/${page}`,
        latest(ambulances.slice(
          (page - 1) * AMBULANCE_PAGE_SIZE,
          page * AMBULANCE_PAGE_SIZE,
        )),
        "0.6",
      );
    }

    for (const ambulance of ambulances) {
      add(`/ambulances/${ambulance._id}`, ambulance.updatedAt || generatedAt, "0.8");
    }

    for (const doctor of doctors) {
      const slug = doctor.slugVersion === 2 ? doctor.slug : String(doctor._id);
      add(`/doctors/${slug}`, doctor.updatedAt || generatedAt, "0.8");
    }

    for (const hospital of hospitals) {
      const slug = hospital.slugVersion === 2 ? hospital.slug : String(hospital._id);
      add(`/hospitals/${slug}`, hospital.updatedAt || generatedAt, "0.8");
    }

    const specialtyProfiles = new Map();
    const cityProfiles = new Map();
    const combinations = new Map();
    for (const doctor of doctors) {
      const specialty = String(doctor.specialty || "").trim();
      const city = String(doctor.city || "").trim();
      const specialtySlug = specialty ? slugify(specialty) : "";
      const citySlug = city ? slugify(city) : "";
      if (specialtySlug && specialtySlug !== "profile") {
        const current = specialtyProfiles.get(specialtySlug);
        if (!current || new Date(doctor.updatedAt || 0) > new Date(current.updatedAt || 0)) {
          specialtyProfiles.set(specialtySlug, { updatedAt: doctor.updatedAt });
        }
      }
      if (citySlug && citySlug !== "profile") {
        const current = cityProfiles.get(citySlug);
        if (!current || new Date(doctor.updatedAt || 0) > new Date(current.updatedAt || 0)) {
          cityProfiles.set(citySlug, { updatedAt: doctor.updatedAt });
        }
      }
      if (!specialtySlug || !citySlug || specialtySlug === "profile" || citySlug === "profile") continue;
      const key = `${specialtySlug}/${citySlug}`;
      const current = combinations.get(key);
      if (!current || new Date(doctor.updatedAt || 0) > new Date(current.updatedAt || 0)) {
        combinations.set(key, { updatedAt: doctor.updatedAt });
      }
    }

    for (const [slug, profile] of specialtyProfiles) {
      add(`/specialist/${slug}`, profile.updatedAt || generatedAt, "0.7");
    }
    for (const [slug, profile] of cityProfiles) {
      add(`/city/${slug}`, profile.updatedAt || generatedAt, "0.7");
    }
    for (const [path, profile] of combinations) {
      add(`/specialist/${path}`, profile.updatedAt || generatedAt, "0.7");
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...entries.values()]
  .map(
    (url) => `  <url>
    <loc>${escapeXml(url.loc)}</loc>
    <lastmod>${new Date(url.lastmod).toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${url.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=900, stale-while-revalidate=3600");
    res.send(xml);
  } catch (error) {
    console.error("Sitemap generation failed:", error);
    res.status(500).type("text/plain").send("Sitemap generation failed");
  }
});

export default router;
