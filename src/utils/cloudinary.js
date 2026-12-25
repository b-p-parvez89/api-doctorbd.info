import { v2 as cloudinary } from "cloudinary";
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function uploadBuffer(
  buffer,
  folder,
  resourceType = "image",
  publicId = undefined,
  deliveryType = "upload",
) {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary is not configured");
  }
  return new Promise((resolve, reject) => {
    const options = {
      folder,
      resource_type: resourceType,
      overwrite: true,
      use_filename: false,
      unique_filename: false,
    };
    if (deliveryType === "authenticated") options.type = "authenticated";
    if (publicId) options.public_id = publicId;

    const stream = cloudinary.uploader.upload_stream(
      options,
      (err, result) => (err ? reject(err) : resolve(result)),
    );
    stream.end(buffer);
  });
}

export function authenticatedImageUrl(publicId) {
  if (!publicId) return "";
  return cloudinary.url(publicId, {
    secure: true,
    resource_type: "image",
    type: "authenticated",
    sign_url: true,
  });
}

export async function deleteAuthenticatedImage(publicId) {
  if (!publicId) return;
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary is not configured");
  }
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: "image",
    type: "authenticated",
    invalidate: true,
  });
  if (!["ok", "not found"].includes(result.result)) {
    throw new Error("Could not remove the private driving-license image.");
  }
}

export default cloudinary;
