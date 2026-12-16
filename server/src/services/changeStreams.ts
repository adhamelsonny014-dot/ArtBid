import type mongoose from "mongoose";
import { Artwork } from "../models/Artwork.js";
import { getIO, rooms } from "../sockets/index.js";

type Change = mongoose.mongo.ChangeStreamDocument<Record<string, any>>;

// Fields whose changes are not worth broadcasting (every page view bumps "views").
const QUIET_FIELDS = new Set(["views"]);

const pipeline = [
  { $match: { operationType: { $in: ["update", "replace"] } } },
  // Don't ship the image bytes through the change stream; clients reload them from the image endpoint.
  { $project: { "fullDocument.image.data": 0 } },
];

let resumeToken: unknown;

/** Turns any edit to an artwork (from the API or straight in Compass) into Socket.io events. */
export function handleArtworkChange(change: Change, emit = broadcast) {
  if (change.operationType !== "update" && change.operationType !== "replace") return;
  const doc = change.fullDocument;
  if (!doc) return; // deleted before the lookup ran
  const artworkId = String(change.documentKey._id);

  const changed =
    change.operationType === "replace"
      ? Object.keys(doc).filter((k) => k !== "_id")
      : [
          ...Object.keys(change.updateDescription.updatedFields ?? {}),
          ...(change.updateDescription.removedFields ?? []),
        ];
  const topLevel = new Set(changed.map((k) => k.split(".")[0]));

  if (topLevel.has("image")) {
    // Date.now(), not image.updatedAt: the T.A. may swap the binary without touching updatedAt.
    const { contentType, size, updatedAt } = doc.image ?? {};
    emit("artwork:imageUpdated", artworkId, { artworkId, version: Date.now(), image: { contentType, size, updatedAt } });
  }

  const fields = [...topLevel].filter((k) => k !== "image" && !QUIET_FIELDS.has(k));
  if (fields.length) {
    const changes = Object.fromEntries(fields.map((k) => [k, doc[k] ?? null]));
    emit("artwork:updated", artworkId, { artworkId, changes });
  }
}

function broadcast(event: string, artworkId: string, payload: unknown) {
  getIO().to([rooms.artwork(artworkId), rooms.gallery]).emit(event, payload);
}

export function startArtworkChangeStream() {
  const stream = Artwork.watch(pipeline, {
    fullDocument: "updateLookup",
    ...(resumeToken ? { resumeAfter: resumeToken } : {}),
  });

  stream.on("change", (change: Change) => {
    resumeToken = change._id;
    try {
      handleArtworkChange(change);
    } catch (err) {
      console.error("Change stream handler failed:", err);
    }
  });

  stream.once("error", (err: { code?: number; message?: string }) => {
    console.error("Change stream error, reconnecting in 2s:", err.message);
    if (err.code === 286) resumeToken = undefined; // ChangeStreamHistoryLost: the token is too old to resume from
    stream.close().catch(() => {});
    setTimeout(startArtworkChangeStream, 2000);
  });

  console.log("Watching artworks for live updates");
}
