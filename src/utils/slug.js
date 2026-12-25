export function slugify(value = "") {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-") || "profile";
}

export async function uniqueSlug(Model, value, suffixes = [], currentId = null) {
  const base = slugify(value);
  if (!/[a-z]/.test(base)) {
    throw new Error("An English name is required to generate a profile slug");
  }

  const candidates = [
    base,
    ...suffixes
      .map((suffix) => slugify(suffix))
      .filter((suffix) => suffix !== "profile")
      .map((suffix) => `${base}-${suffix}`),
  ];

  for (const slug of candidates) {
    const query = { slug };
    if (currentId) query._id = { $ne: currentId };
    const exists = await Model.exists(query);
    if (!exists) return slug;
  }

  let counter = 2;
  while (true) {
    const slug = `${base}-${counter++}`;
    const query = { slug };
    if (currentId) query._id = { $ne: currentId };
    if (!await Model.exists(query)) return slug;
  }
}
