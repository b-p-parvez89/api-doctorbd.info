import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import Hospital from '../models/Hospital.js';
import HospitalInvite from '../models/HospitalInvite.js';
import User from '../models/User.js';
import { notifyAdmins } from '../utils/notify.js';
import { uniqueSlug } from '../utils/slug.js';
import { isValidDistrictUpazila, normalizeDistrict } from '../utils/bangladeshLocation.js';

const tokenHash = value => crypto.createHash('sha256').update(value).digest('hex');

export async function createInvite(req, res) {
  const raw = crypto.randomBytes(32).toString('hex');
  const email = String(req.body?.email || '').trim().toLowerCase();
  await HospitalInvite.create({ tokenHash: tokenHash(raw), email: email || undefined, expiresAt: new Date(Date.now() + 7 * 86400000), createdBy: req.user.id });
  const base = (process.env.CLIENT_URL || 'https://doctorbd.info').split(',')[0].trim().replace(/\/$/, '');
  res.status(201).json({ url: `${base}/hospital-register/${raw}`, expiresAt: new Date(Date.now() + 7 * 86400000) });
}

export async function inviteInfo(req, res) {
  const invite = await HospitalInvite.findOne({ tokenHash: tokenHash(req.params.token), usedAt: null, expiresAt: { $gt: new Date() } }).select('email expiresAt');
  if (!invite) return res.status(404).json({ message: 'This registration link is invalid or expired.' });
  res.json({ email: invite.email || '', expiresAt: invite.expiresAt });
}

export async function registerHospital(req, res) {
  const invite = req.params.token
    ? await HospitalInvite.findOne({ tokenHash: tokenHash(req.params.token), usedAt: null, expiresAt: { $gt: new Date() } })
    : null;
  if (req.params.token && !invite) return res.status(404).json({ message: 'This registration link is invalid or expired.' });
  const { name, englishName, email, phone, password, address, city, district, upazila, location } = req.body || {};
  const cleanEmail = String(email || invite?.email || '').trim().toLowerCase();
  if (!name?.trim() || !englishName?.trim() || !cleanEmail || !password || String(password).length < 8) return res.status(400).json({ message: 'Hospital name, English name, email and a password of at least 8 characters are required.' });
  if (invite?.email && cleanEmail !== invite.email) return res.status(400).json({ message: 'Use the email address this link was issued to.' });
  if (!isValidDistrictUpazila(district, upazila)) return res.status(400).json({ message: 'Choose an upazila from the selected district.' });
  if (await User.findOne({ $or: [{ email: cleanEmail }, ...(phone ? [{ phone: String(phone).trim() }] : [])] })) return res.status(409).json({ message: 'Email or phone number is already registered.' });
  const user = await User.create({ name: name.trim(), email: cleanEmail, phone: String(phone || '').trim(), passwordHash: await bcrypt.hash(password, 12), role: 'hospital', active: true, phoneVerified: false });
  let hospital;
  try {
    hospital = await Hospital.create({
      user: user._id,
      name: name.trim(),
      englishName: englishName.trim(),
      slug: await uniqueSlug(Hospital, englishName.trim(), [city]),
      slugVersion: 2,
      email: cleanEmail,
      phone,
      address,
      city,
      district: normalizeDistrict(district),
      upazila,
      location,
      verified: false,
    });
    if (invite) { invite.usedAt = new Date(); await invite.save(); }
  } catch (error) {
    await User.findByIdAndDelete(user._id);
    throw error;
  }
  await notifyAdmins('NEW_HOSPITAL', 'Hospital registration pending', `${hospital.name} submitted a registration and is waiting for approval.`, hospital._id, 'Hospital');
  res.status(201).json({ ok: true, message: 'Registration submitted. You can sign in after administrator approval.' });
}
