import mongoose from 'mongoose';
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const schema = new mongoose.Schema({
  name:{type:String,required:true,trim:true},
  email:{type:String,required:true,unique:true,lowercase:true,trim:true},
  phone:{type:String,trim:true},
  passwordHash:{type:String},
  role:{type:String,enum:['patient','doctor','hospital','admin'],default:'patient'},
  avatar:String, gender:String, age:Number, address:String, city:String,
  bloodDonor:{type:Boolean,default:false,index:true},
  bloodGroup:{type:String,enum:BLOOD_GROUPS},
  district:String,
  upazila:String,
  active:{type:Boolean,default:true},
  phoneVerified:{type:Boolean,default:false},
  authOtpHash:String, authOtpExpiresAt:Date,
  emailOtpHash:String, emailOtpExpiresAt:Date, emailVerified:{type:Boolean,default:false},
  otpHash:String, otpExpiresAt:Date,
  resetOtpHash:String, resetOtpExpiresAt:Date, resetOtpVerifiedAt:Date
},{timestamps:true});
schema.index({role:1,bloodDonor:1,bloodGroup:1,district:1,upazila:1,active:1,phoneVerified:1});
export default mongoose.model('User',schema);
