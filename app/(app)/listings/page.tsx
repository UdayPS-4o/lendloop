"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Inbox, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AvailabilityLine } from "@/components/tools/Availability";
import { CategoryIcon } from "@/components/tools/CategoryIcon";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITION_LABELS,
  CONDITIONS,
  type Category,
  type Condition,
  LIMITS,
} from "@/convex/lib/domain";
import { useRunner } from "@/lib/useAction";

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
      <PageHeader eyebrow="Tools you lend" title="My listings">
        <Button onClick={openCreate}>Lend a tool</Button>
      </PageHeader>

      {listings === undefined ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : listings.length === 0 ? (
        <EmptyState
          title="Nothing on your peg yet"
          body="List a tool you're happy to lend — a drill, a ladder, the pasta machine you used once. Neighbours ask; you decide."
          action={<Button onClick={openCreate}>List your first tool</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {listings.map((tool) => (
            <li key={tool._id} className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-4 sm:flex-row sm:items-center sm:p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-moss text-shop">
                <CategoryIcon category={tool.category} size={20} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Link href={`/tools/${tool._id}`} className="text-[15px] font-semibold hover:text-shop">
                    {tool.name}
                  </Link>
                  <span className="stamp text-[10px] text-ink-faint">
                    {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <AvailabilityLine availability={tool.availability} isMine />
                  {tool.pendingRequests > 0 && (
                    <Link href="/incoming" className="inline-flex items-center gap-1 text-xs font-semibold text-[#6b5000] hover:underline">
                      <Inbox size={13} /> {tool.pendingRequests} {tool.pendingRequests === 1 ? "request" : "requests"} waiting
                    </Link>
                  )}
                  {tool.upcomingLoans > 0 && (
                    <span className="text-xs text-ink-faint">
                      {tool.upcomingLoans} upcoming {tool.upcomingLoans === 1 ? "booking" : "bookings"}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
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

      <Dialog open={creating} onClose={closeCreate} title="Lend a tool">
        {creating && <ToolForm onDone={closeCreate} />}
      </Dialog>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Edit listing">
        {editing && <ToolForm existing={editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <RemoveDialog tool={removing} onClose={() => setRemoving(null)} />
    </>
  );
}

function ToolForm({ existing, onDone }: { existing?: Listing; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { run, pending } = useRunner();
  const [name, setName] = useState(existing?.name ?? "");
  const [category, setCategory] = useState<Category>(existing?.category ?? "power_tools");
  const [condition, setCondition] = useState<Condition>(existing?.condition ?? "good");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [touched, setTouched] = useState(false);

  const nameError =
    name.trim().length < LIMITS.toolName.min ? `Give it a name (at least ${LIMITS.toolName.min} characters).` : null;
  const descError =
    description.trim().length < LIMITS.description.min
      ? `Add a short description (at least ${LIMITS.description.min} characters) — what's included, any quirks.`
      : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (nameError || descError) return;
    const fields = { name, category, condition, description };
    const ok = existing
      ? await run("save", async () => {
          await update({ toolId: existing._id, ...fields });
          return true;
        }, "Listing updated")
      : await run("save", async () => {
          await create(fields);
          return true;
        }, "Listed — it's on the board now");
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="What is it?" htmlFor="tool-name" error={touched ? nameError : null}>
        <Input
          id="tool-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.toolName.max}
          placeholder="Cordless drill (18V)"
          autoFocus
        />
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
        <Textarea
          id="tool-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={LIMITS.description.max}
          placeholder="Makita with two batteries, a charger and a box of bits."
        />
      </Field>
      <p className="text-xs text-ink-faint">
        Signed-out visitors only ever see the name and category. Your name and the description are for signed-in neighbours.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending === "save"}>
          {existing ? "Save changes" : "List tool"}
        </Button>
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
    <Dialog open={tool !== null} onClose={onClose} title="Remove this listing?">
      {tool && (
        <div className="space-y-4 text-sm text-ink-soft">
          <p>
            <span className="font-semibold text-ink">{tool.name}</span> comes off the board. Pending requests are declined and
            bookings that haven&apos;t started are cancelled — those neighbours get a note.
          </p>
          <p>If someone has it right now, that loan stays open so you can still mark it returned.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Keep listing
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
