import { Schema, model, type InferSchemaType, type Types } from "mongoose";

export const ROLES = ["buyer", "artist", "admin"] as const;
export type Role = (typeof ROLES)[number];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ROLES, default: "buyer" },
  // Optional avatar, stored as BSON BinData like artwork images.
  avatar: {
    type: new Schema({ data: Buffer, contentType: String }, { _id: false }),
    default: undefined,
  },
  watchlist: [{ type: Schema.Types.ObjectId, ref: "Artwork" }],
  createdAt: { type: Date, default: Date.now },
});

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const User = model("User", userSchema);
