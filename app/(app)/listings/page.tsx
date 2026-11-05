"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Camera, Inbox, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AvailabilityLine } from "@/components/tools/Availability";
import { ToolPhoto } from "@/components/tools/ToolPhoto";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, CATEGORY_LABELS, CONDITION_LABELS, CONDITIONS, type Category, type Condition, LIMITS } from "@/convex/lib/domain";
import { preparePhoto, uploadPhoto } from "@/lib/photo";
import { useRunner } from "@/lib/useAction";
import { errorMessage } from "@/lib/utils";

type Listing = FunctionReturnType<typeof api.tools.mine>[number];

export default function ListingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-40" />}>
      <Listings />
    </Suspense>
  );
}

function Listings() {
  const listings = useQuery(api.tools.mine);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = useState<Listing | null>(null);
  const [removing, setRemoving] = useState<Listing | null>(null);
  const creating = params.get("new") === "1";

  const openCreate = () => router.replace(`${pathname}?new=1`, { scroll: false });
  const closeCreate = () => router.replace(pathname, { scroll: false });

  return (
    <>
      <PageHeader eyebrow="Things you lend" title="My tools">
        <Button size="lg" onClick={openCreate}>
          <Plus size={18} strokeWidth={3} /> Lend a tool
        </Button>
      </PageHeader>

      {listings === undefined ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <EmptyState
          title="Nothing on your hook yet"
          body="Hang up something you're happy to lend — a drill, a ladder, the pasta machine you used once. Neighbours ask; you decide."
          action={<Button onClick={openCreate}>List your first tool</Button>}
        />
      ) : (
        <ul className="space-y-4">
          {listings.map((tool) => (
            <li key={tool._id} className="sheet flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <ToolPhoto url={tool.photoUrl} category={tool.category} name={tool.name} className="aspect-[4/3] w-full shrink-0 sm:w-40" iconSize={36} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/tools/${tool._id}`} className="font-display text-[24px] font-extrabold uppercase leading-none hover:underline">
                    {tool.name}
                  </Link>
                  <Badge>{CATEGORY_LABELS[tool.category]}</Badge>
                  <Badge>{CONDITION_LABELS[tool.condition]}</Badge>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <AvailabilityLine availability={tool.availability} isMine />
                  {tool.pendingRequests > 0 && (
                    <Link href="/incoming" className="inline-flex items-center gap-1 border-2 border-ink bg-tag px-1.5 py-px text-[12px] font-bold">
                      <Inbox size={13} /> {tool.pendingRequests} {tool.pendingRequests === 1 ? "request" : "requests"} waiting
                    </Link>
                  )}
                  {tool.upcomingLoans > 0 && (
                    <span className="text-[13px] font-medium text-ink-faint">
                      {tool.upcomingLoans} upcoming {tool.upcomingLoans === 1 ? "booking" : "bookings"}
                    </span>
                  )}
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-[13px] text-ink-soft">
                  <KeyRound size={14} className="mt-0.5 shrink-0" />
                  {tool.pickupNote ? <span className="line-clamp-1">{tool.pickupNote}</span> : <span className="italic">No pickup details yet — add them so approved borrowers know where to go.</span>}
                </p>
              </div>
              <div className="flex gap-2 sm:flex-col">
                <Button size="sm" variant="secondary" onClick={() => setEditing(tool)}>
                  <Pencil size={13} /> Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRemoving(tool)} aria-label={`Remove ${tool.name}`}>
                  <Trash2 size={13} /> Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={creating} onClose={closeCreate} title="Lend a tool" wide>
        {creating && <ToolForm onDone={closeCreate} />}
      </Dialog>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Edit listing" wide>
        {editing && <ToolForm existing={editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <RemoveDialog tool={removing} onClose={() => setRemoving(null)} />
    </>
  );
}

type PhotoState = { kind: "keep" } | { kind: "remove" } | { kind: "new"; storageId: Id<"_storage">; preview: string };

function ToolForm({ existing, onDone }: { existing?: Listing; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const setPhoto = useMutation(api.tools.setPhoto);
  const generateUploadUrl = useMutation(api.tools.generateUploadUrl);
  const { run, pending } = useRunner();
  const [name, setName] = useState(existing?.name ?? "");
  const [category, setCategory] = useState<Category>(existing?.category ?? "power_tools");
  const [condition, setCondition] = useState<Condition>(existing?.condition ?? "good");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [pickupNote, setPickupNote] = useState(existing?.pickupNote ?? "");
  const [photo, setPhotoState] = useState<PhotoState>({ kind: "keep" });
  const [uploading, setUploading] = useState(false);
  const [touched, setTouched] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (photo.kind === "new") URL.revokeObjectURL(photo.preview);
  }, [photo]);

  const nameError = name.trim().length < LIMITS.toolName.min ? `Give it a name (at least ${LIMITS.toolName.min} characters).` : null;
  const descError =
    description.trim().length < LIMITS.description.min ? `Add a short description (at least ${LIMITS.description.min} characters) — what's included, any quirks.` : null;
  const previewUrl = photo.kind === "new" ? photo.preview : photo.kind === "remove" ? null : (existing?.photoUrl ?? null);

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const blob = await preparePhoto(file);
      const storageId = (await uploadPhoto(await generateUploadUrl(), blob)) as Id<"_storage">;
      setPhotoState({ kind: "new", storageId, preview: URL.createObjectURL(blob) });
    } catch (err) {
      toast.error(err instanceof Error && !("data" in err) ? err.message : errorMessage(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (nameError || descError) return;
    const fields = { name, category, condition, description, pickupNote: pickupNote.trim() || undefined };
    const ok = await run(
      "save",
      async () => {
        const toolId = existing ? (await update({ toolId: existing._id, ...fields }), existing._id) : await create(fields);
        if (photo.kind === "new") await setPhoto({ toolId, storageId: photo.storageId });
        if (photo.kind === "remove") await setPhoto({ toolId, storageId: null });
        return true;
      },
      existing ? "Listing updated" : "Hung up — it's on the board now",
    );
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-6 md:grid-cols-[220px_1fr]" noValidate>
      <div className="space-y-2">
        <span className="block text-[13px] font-bold uppercase tracking-[0.04em]">Photo</span>
        <ToolPhoto url={previewUrl} category={category} name={name || "Your tool"} className="aspect-[4/3] w-full" iconSize={40} />
        <input ref={fileRef} type="file" accept="image/*" className="sr-only" id="tool-photo" onChange={(e) => pickPhoto(e.target.files?.[0])} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}>
            <Camera size={14} /> {previewUrl ? "Change" : "Add photo"}
          </Button>
          {previewUrl && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setPhotoState({ kind: "remove" })}>
              <X size={14} /> Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-ink-faint">Shrunk on your device before upload. Location data in the photo is stripped.</p>
      </div>

      <div className="space-y-4">
        <Field label="What is it?" htmlFor="tool-name" error={touched ? nameError : null}>
          <Input id="tool-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.toolName.max} placeholder="Cordless drill (18V)" autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="tool-category">
            <Select id="tool-category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Condition" htmlFor="tool-condition">
            <Select id="tool-condition" value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {CONDITION_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field
          label="Description"
          htmlFor="tool-description"
          error={touched ? descError : null}
          hint={`What's included, how to use it, how you'd like it back. ${description.length}/${LIMITS.description.max}`}
        >
          <Textarea id="tool-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={LIMITS.description.max} placeholder="Makita with two batteries, a charger and a box of bits." />
        </Field>
        <Field
          label="Pickup details (private)"
          htmlFor="tool-pickup"
          hint={`Where and when to collect. Only a borrower you've approved sees this. ${pickupNote.length}/${LIMITS.pickupNote.max}`}
        >
          <Textarea id="tool-pickup" value={pickupNote} onChange={(e) => setPickupNote(e.target.value)} maxLength={LIMITS.pickupNote.max} placeholder="Blue door at no. 22 — weekday evenings after 6." className="min-h-16" />
        </Field>
        <p className="border-l-4 border-ink bg-manila px-3 py-2 text-xs">
          Signed-out visitors only ever see the name and category. Members see your first name, last initial and area — never your email.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={pending === "save"} disabled={uploading}>
            {existing ? "Save changes" : "Hang it on the board"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function RemoveDialog({ tool, onClose }: { tool: Listing | null; onClose: () => void }) {
  const remove = useMutation(api.tools.remove);
  const { run, pending } = useRunner();
  async function confirm(toolId: Id<"tools">) {
    const r = await run("remove", () => remove({ toolId }), (res) =>
      res.affectedRequests > 0
        ? `Removed. ${res.affectedRequests} ${res.affectedRequests === 1 ? "neighbour was" : "neighbours were"} told it's no longer available.`
        : "Listing removed",
    );
    if (r) onClose();
  }
  return (
    <Dialog open={tool !== null} onClose={onClose} title="Take it off the board?">
      {tool && (
        <div className="space-y-4 text-[15px]">
          <p>
            <b>{tool.name}</b> comes off the board and its photo is deleted. Pending requests are declined and bookings that haven&apos;t started are
            cancelled — those neighbours get a note.
          </p>
          <p className="text-ink-soft">If someone has it right now, that loan stays open so you can still mark it returned.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => confirm(tool._id)} loading={pending === "remove"}>
              Remove listing
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
