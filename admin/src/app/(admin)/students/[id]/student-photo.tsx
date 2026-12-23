"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { removeStudentPhoto, uploadStudentPhoto } from "@/app/(admin)/students/photo-actions";
import { btn } from "@/components/ui";
import { PHOTO_HEIGHT, PHOTO_WIDTH, cropBox } from "@/lib/photo";
import { cropToJpeg, loadImage, releaseImage } from "@/lib/photo-canvas";
import { say } from "@/lib/say";

const BOX_W = 200;
const BOX_H = (BOX_W * PHOTO_HEIGHT) / PHOTO_WIDTH;

type Editing = { img: HTMLImageElement; url: string; zoom: number; dx: number; dy: number };

export function StudentPhoto({ studentId, url, canEdit }: { studentId: string; url: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);

  async function picked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // picking the same file again should work too
    if (!file) return;
    setMessage(null);
    try {
      const img = await loadImage(file);
      if (editing) releaseImage(editing.img);
      setEditing({ img, url: img.src, zoom: 1, dx: 0, dy: 0 });
    } catch {
      setMessage(say("This file could not be opened as a photo. Give a JPG or PNG.", "এই ফাইলটা ছবি হিসেবে খোলা গেল না। JPG বা PNG দিন।"));
    }
  }

  function close() {
    if (editing) releaseImage(editing.img);
    setEditing(null);
  }

  function save() {
    if (!editing) return;
    const { img, zoom, dx, dy } = editing;
    start(async () => {
      try {
        const blob = await cropToJpeg(img, cropBox(img.naturalWidth, img.naturalHeight, zoom, dx, dy));
        const fd = new FormData();
        fd.set("student_id", studentId);
        fd.set("photo", blob, "photo.jpg");
        const r = await uploadStudentPhoto(fd);
        if (!r.ok) {
          setMessage(r.message);
          return;
        }
        releaseImage(img);
        setEditing(null);
        setMessage(null);
        router.refresh();
      } catch {
        setMessage(say("The photo could not be made. Try another one.", "ছবি তৈরি করা গেল না। অন্য ছবি দিয়ে চেষ্টা করুন।"));
      }
    });
  }

  function remove() {
    if (!confirm(say("Delete the photo?", "ছবিটা মুছে ফেলবেন?"))) return;
    start(async () => {
      const r = await removeStudentPhoto(studentId);
      if (!r.ok) setMessage(r.message);
      else router.refresh();
    });
  }

  const crop = editing ? cropBox(editing.img.naturalWidth, editing.img.naturalHeight, editing.zoom, editing.dx, editing.dy) : null;
  const shownW = crop ? BOX_W / crop.w : 0;
  const shownH = crop ? BOX_H / crop.h : 0;

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, dx: editing.dx, dy: editing.dy };
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || !editing || !crop) return;
    // Moving the picture right shows more of its left side. dx runs -1..1 across the spare room.
    const roomX = (1 - crop.w) * shownW;
    const roomY = (1 - crop.h) * shownH;
    const nx = roomX > 0 ? d.dx - (2 * (e.clientX - d.x)) / roomX : 0;
    const ny = roomY > 0 ? d.dy - (2 * (e.clientY - d.y)) / roomY : 0;
    setEditing({ ...editing, dx: Math.max(-1, Math.min(1, nx)), dy: Math.max(-1, Math.min(1, ny)) });
  }
  function onPointerUp() {
    drag.current = null;
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-start gap-4">
        {editing && crop ? (
          <div
            role="img"
            aria-label={say("The part of the photo to keep", "ছবির যে অংশ থাকবে")}
            className="shrink-0 cursor-move touch-none overflow-hidden rounded-lg border border-field bg-page"
            style={{
              width: BOX_W,
              height: BOX_H,
              backgroundImage: `url(${editing.url})`,
              backgroundSize: `${shownW}px ${shownH}px`,
              backgroundPosition: `${-crop.x * shownW}px ${-crop.y * shownH}px`,
              backgroundRepeat: "no-repeat",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        ) : url ? (
          // A signed link to a private file: next/image would fetch and cache it on the server.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={say("Photo of the student", "স্টুডেন্টের ছবি")} width={100} height={120} className="h-30 w-25 shrink-0 rounded-lg border border-line object-cover" />
        ) : (
          <div className="flex h-30 w-25 shrink-0 items-center justify-center rounded-lg border border-dashed border-field text-[13px] text-muted">
            {say("No photo", "ছবি নেই")}
          </div>
        )}

        {canEdit ? (
          editing ? (
            <div className="grid gap-3 text-[14px]">
              <p className="text-muted">{say("Drag the photo to move it and change its size below. What you see in the box is what is kept.", "ছবি টেনে সরান, নিচে বড়-ছোট করুন। বাক্সে যা দেখছেন, তা-ই থাকবে।")}</p>
              <label className="grid gap-1">
                <span className="text-[13px] text-muted">{say("Make it larger", "বড় করুন")}</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={editing.zoom}
                  onChange={(e) => setEditing({ ...editing, zoom: Number(e.target.value) })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn.primary} onClick={save} disabled={pending}>
                  {pending ? say("Saving…", "রাখা হচ্ছে…") : say("Save", "সেভ")}
                </button>
                <button type="button" className={btn.secondary} onClick={close} disabled={pending}>
                  {say("Cancel", "বাতিল")}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn.secondary} onClick={() => fileInput.current?.click()} disabled={pending}>
                {url ? say("Change", "বদলান") : say("Choose a picture", "ছবি দিন")}
              </button>
              <button type="button" className={`${btn.secondary} sm:hidden`} onClick={() => cameraInput.current?.click()} disabled={pending}>
                {say("Camera", "ক্যামেরা")}
              </button>
              {url ? (
                <button type="button" className={`${btn.secondary} text-bad`} onClick={remove} disabled={pending}>
                  {say("Delete", "মুছুন")}
                </button>
              ) : null}
            </div>
          )
        ) : null}
      </div>
      {message ? (
        <p role="alert" className="text-[14px] text-bad">
          {message}
        </p>
      ) : null}
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={picked} />
      <input ref={cameraInput} type="file" accept="image/*" capture="user" className="hidden" onChange={picked} />
    </div>
  );
}
