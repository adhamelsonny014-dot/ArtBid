import { motion } from "framer-motion";
import { ImagePlus, Upload } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { CATEGORIES, createArtwork, errorMessage } from "../api/client";
import { formatKB, toLocalInput } from "../utils/format";
import { validateImage } from "../utils/image";

const HOUR = 3_600_000;

export function UploadPage() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [defaults] = useState(() => ({ start: toLocalInput(new Date()), end: toLocalInput(new Date(Date.now() + 72 * HOUR)) }));

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function choose(f: File | undefined) {
    if (!f) return;
    const problem = validateImage(f);
    if (problem) return void toast.error(problem);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files[0]);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return void toast.error("Please choose an image");
    const form = new FormData(e.currentTarget);
    const start = new Date(String(form.get("auctionStart")));
    const end = new Date(String(form.get("auctionEnd")));
    if (end <= start) return void toast.error("The auction must end after it starts");
    if (end <= new Date()) return void toast.error("The auction end must be in the future");
    form.set("auctionStart", start.toISOString());
    form.set("auctionEnd", end.toISOString());
    form.set("image", file);

    setSubmitting(true);
    try {
      const artwork = await createArtwork(form);
      toast.success("Artwork uploaded");
      navigate(`/artworks/${artwork._id}`);
    } catch (err) {
      toast.error(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <motion.main
      className="mx-auto max-w-5xl px-4 py-10"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <h1 className="font-display text-4xl">Upload artwork</h1>
      <p className="mt-2 text-muted">Your image is stored directly inside the database.</p>

      <form onSubmit={onSubmit} className="mt-8 grid gap-8 md:grid-cols-2">
        <div
          role="button"
          tabIndex={0}
          aria-label="Choose an image: drop a file here or press Enter to browse"
          onClick={() => fileInput.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex min-h-80 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition ${
            dragging ? "border-gold bg-gold/10" : "border-line bg-panel hover:border-gold/60"
          }`}
        >
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => choose(e.target.files?.[0])}
          />
          {preview && file ? (
            <div className="w-full">
              <img src={preview} alt="Preview of the chosen image" className="max-h-[28rem] w-full object-contain" />
              <p className="p-3 text-center text-sm text-muted">
                {file.name} · {formatKB(file.size)} · click to change
              </p>
            </div>
          ) : (
            <div className="p-8 text-center text-muted">
              <ImagePlus className="mx-auto mb-3 text-gold" size={40} />
              <p className="text-paper">Drag & drop your image here</p>
              <p className="mt-1 text-sm">or click to browse · JPEG, PNG or WebP · up to 5 MB</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="title">Title</label>
            <input id="title" name="title" className="input" required maxLength={120} placeholder="Golden Hour Over the Nile" />
          </div>
          <div>
            <label className="label" htmlFor="description">Description</label>
            <textarea id="description" name="description" className="input" rows={4} maxLength={2000} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="category">Category</label>
              <select id="category" name="category" className="input capitalize" defaultValue="painting">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tags">Tags (comma separated)</label>
              <input id="tags" name="tags" className="input" placeholder="modern, warm" />
            </div>
            <div>
              <label className="label" htmlFor="startingPrice">Starting price (EGP)</label>
              <input id="startingPrice" name="startingPrice" type="number" min={0} step={1} className="input" required defaultValue={1000} />
            </div>
            <div>
              <label className="label" htmlFor="minIncrement">Minimum increment (EGP)</label>
              <input id="minIncrement" name="minIncrement" type="number" min={1} step={1} className="input" required defaultValue={50} />
            </div>
            <div>
              <label className="label" htmlFor="auctionStart">Auction starts</label>
              <input id="auctionStart" name="auctionStart" type="datetime-local" className="input" required defaultValue={defaults.start} />
            </div>
            <div>
              <label className="label" htmlFor="auctionEnd">Auction ends</label>
              <input id="auctionEnd" name="auctionEnd" type="datetime-local" className="input" required defaultValue={defaults.end} />
            </div>
          </div>
          <button className="btn-gold w-full py-3" disabled={submitting}>
            <Upload size={18} /> {submitting ? "Uploading…" : "Publish artwork"}
          </button>
        </div>
      </form>
    </motion.main>
  );
}
