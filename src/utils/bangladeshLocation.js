import { DISTRICT_UPAZILAS } from "../data/bangladeshUpazilas.mjs";

const normalizeName = (value) =>
  String(value || "")
    .replace(/[’‘]/g, "'")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function normalizeDistrict(value) {
  const normalized = normalizeName(value);
  return Object.keys(DISTRICT_UPAZILAS).find(
    (district) => normalizeName(district) === normalized,
  );
}

export function isValidDistrictUpazila(districtValue, upazilaValue) {
  const district = normalizeDistrict(districtValue);
  const upazila = String(upazilaValue || "").trim();
  if (districtValue && !district) return false;
  if (upazila && (!district || !DISTRICT_UPAZILAS[district]?.includes(upazila))) {
    return false;
  }
  return true;
}
