import { Schema, model } from "mongoose";

// Bids live in their own collection so artwork documents never grow without limit.
const bidSchema = new Schema({
  artwork: { type: Schema.Types.ObjectId, ref: "Artwork", required: true },
  bidder: { type: Schema.Types.ObjectId, ref: "User", required: true },
  amount: { type: Number, required: true, min: 0 },
  createdAt: { type: Date, default: Date.now },
});

bidSchema.index({ artwork: 1, createdAt: -1 });
bidSchema.index({ bidder: 1 });

export const Bid = model("Bid", bidSchema);
