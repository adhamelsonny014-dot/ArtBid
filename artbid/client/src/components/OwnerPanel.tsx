import { Download, ImageUp, Pencil, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import {
  CATEGORIES,
  deleteArtwork,
  downloadUrl,
  errorMessage,
  replaceImage,
  updateArtwork,
  type Artwork,
  type ImageInfo,
} from "../api/client";
import { formatDateTime, formatKB, toLocalInput } from "../utils/format";
import { validateImage } from "../utils/image";

interface Props {
  artwork: Artwork;
  onUpdated: (a: Artwork) => void;
  onImageReplaced: (image: ImageInfo) => void;
}

/** Owner/admin tools: edit details, replace or download the image, image info, delete. */
export function OwnerPanel({ artwork, onUpdated, onImageReplaced }: Props) {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const noBids = artwork.bidCount === 0;
  const ended = artwork.status === "sold" || artwork.status === "unsold";

  async function onReplace(file: File | undefined) {
    if (!file) return;
    const problem = validateImage(file);
    if (problem) return void toast.error(problem);
    setBusy(true);
    try {
      onImageReplaced(await replaceImage(artwork._id, file));
      toast.success("Image replaced");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      title: f.get("title"),
      description: f.get("description"),
      category: f.get("category"),
      tags: f.get("tags"),
    };
    if (noBids && !ended) {
      body.startingPrice = Number(f.get("startingPrice"));
      body.minIncrement = Number(f.get("minIncrement"));
      body.auctionEnd = new Date(String(f.get("auctionEnd"))).toISOString();
    }
    setBusy(true);
    try {
      onUpdated(await updateArtwork(artwork._id, body));
      setEditing(false);
      toast.success("Artwork updated");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete "${artwork.title}"? This can't be undone.`)) return;
    try {
      await deleteArtwork(artwork._id);
      toast.success("Artwork deleted");
      navigate("/");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <section className="rounded-2xl border border-line bg-panel p-5" aria-labelledby="owner-tools">
      <h2 id="owner-tools" className="mb-4 font-display text-lg text-gold">Owner tools</h2>

      <dl className="mb-4 grid grid-cols-3 gap-3 text-sm">
        <div><dt className="text-muted">Type</dt><dd>{artwork.image.contentType}</dd></div>
        <div><dt className="text-muted">Size</dt><dd>{formatKB(artwork.image.size)}</dd></div>
        <div><dt className="text-muted">Updated</dt><dd>{formatDateTime(artwork.image.updatedAt)}</dd></div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => onReplace(e.target.files?.[0])}
        />
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => fileInput.current?.click()}>
          <ImageUp size={16} /> Replace image
        </button>
        <a className="btn-ghost" href={downloadUrl(artwork._id)}>
          <Download size={16} /> Download original
        </a>
        <button type="button" className="btn-ghost" onClick={() => setEditing((v) => !v)}>
          <Pencil size={16} /> {editing ? "Cancel edit" : "Edit details"}
        </button>
        {noBids && (
          <button type="button" className="btn-ghost hover:border-red-400 hover:text-red-400" onClick={onDelete}>
            <Trash2 size={16} /> Delete
          </button>
        )}
      </div>

      {editing && (
        <form onSubmit={onSave} className="mt-5 space-y-3">
          <div>
            <label className="label" htmlFor="e-title">Title</label>
            <input id="e-title" name="title" className="input" defaultValue={artwork.title} required maxLength={120} />
          </div>
          <div>
            <label className="label" htmlFor="e-desc">Description</label>
            <textarea id="e-desc" name="description" className="input" rows={3} defaultValue={artwork.description} maxLength={2000} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="e-cat">Category</label>
              <select id="e-cat" name="category" className="input capitalize" defaultValue={artwork.category}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="e-tags">Tags (comma separated)</label>
              <input id="e-tags" name="tags" className="input" defaultValue={artwork.tags.join(", ")} />
            </div>
          </div>
          {noBids && !ended ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="e-price">Starting price (EGP)</label>
                <input id="e-price" name="startingPrice" type="number" min={0} step={1} className="input" defaultValue={artwork.startingPrice} required />
              </div>
              <div>
                <label className="label" htmlFor="e-inc">Min increment</label>
                <input id="e-inc" name="minIncrement" type="number" min={1} step={1} className="input" defaultValue={artwork.minIncrement} required />
              </div>
              <div>
                <label className="label" htmlFor="e-end">Auction ends</label>
                <input id="e-end" name="auctionEnd" type="datetime-local" className="input" defaultValue={toLocalInput(artwork.auctionEnd)} required />
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Price and dates are locked once bidding has started.</p>
          )}
          <button className="btn-gold" disabled={busy}>Save changes</button>
        </form>
      )}
    </section>
  );
}
