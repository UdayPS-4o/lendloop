import { PublicShell } from "@/components/layout/PublicShell";
import { CommunityName, HeroBoard, HouseRules, JoinCta, LiveCounts, PublicCatalogue, Tagline } from "./landing";

const STEPS = [
  ["Hang it up", "List the drill in your garage with a photo and its quirks. Signed-out visitors only ever see its name."],
  ["Ask for dates", "Pick the days you need it. The lender says yes or no, and you sort out pickup in the loan's private chat."],
  ["Bring it back", "The lender marks it returned. Running late? You get one friendly nudge a day until it's home."],
] as const;

export default function Home() {
  return (
    <PublicShell>
      <section className="pegboard border-b-[3px] border-ink">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-5 lg:grid-cols-[1.05fr_1fr] lg:pb-20 lg:pt-16">
          <div>
            <p className="stamp mb-5 inline-block bg-ink px-2 py-1 text-tag">
              <CommunityName fallback="A neighbourhood tool library" />
            </p>
            <h1 className="font-stencil text-[clamp(3.4rem,8.4vw,6.6rem)] font-black uppercase leading-[0.84] tracking-[0.005em] text-ink">
              Borrow it.
              <br />
              Lend it.
              <br />
              Bring it{" "}
              <span className="relative inline-block">
                <span className="relative z-10">back.</span>
                <span className="absolute inset-x-[-0.1em] bottom-[0.04em] top-[0.46em] -rotate-2 bg-tag" aria-hidden />
              </span>
            </h1>
            <p className="mt-7 max-w-[30rem] text-lg font-semibold leading-[1.9] text-ink">
              {/* A flat painted backing per line, so the holes don't fight the text. */}
              <span className="on-board">
                <Tagline /> No rental fees, no deposits — just neighbours sharing the stuff that sits in garages.
              </span>
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <JoinCta />
              <a href="#board" className="on-board text-[15px] font-bold text-ink underline decoration-2 underline-offset-4 hover:decoration-tag">
                See what&apos;s on the board
              </a>
            </div>
            <div className="mt-8">
              <LiveCounts />
            </div>
          </div>
          <HeroBoard />
        </div>
      </section>

      <section id="board" className="bg-board-deep/60 border-b-[3px] border-ink">
        <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-5">
          <PublicCatalogue />
        </div>
      </section>

      <section className="bg-manila border-b-[3px] border-ink">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-5">
          <h2 className="font-stencil text-4xl font-black uppercase tracking-[0.02em] sm:text-5xl">How a loan works</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="sheet relative p-6 pt-7">
                <span className="absolute -top-5 left-5 grid size-11 place-items-center border-[2.5px] border-ink bg-tag font-stencil text-2xl font-black">{i + 1}</span>
                <p className="mt-2 font-display text-[28px] font-extrabold uppercase leading-none">{title}</p>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-ink text-manila">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-16 sm:px-5 lg:grid-cols-2">
          <div>
            <h2 className="font-stencil text-4xl font-black uppercase tracking-[0.02em] text-tag sm:text-5xl">House rules</h2>
            <p className="mt-2 text-[15px]">Everyone agrees to these when they join.</p>
            <div className="sheet mt-6 p-5 text-ink">
              <HouseRules />
            </div>
          </div>
          <div>
            <h2 className="font-stencil text-4xl font-black uppercase tracking-[0.02em] text-tag sm:text-5xl">Who sees what</h2>
            <dl className="mt-6 space-y-5 text-[15px] leading-relaxed">
              {[
                ["Anyone", "Tool names and categories, and how many are out. Nothing about who owns them."],
                ["Members", "First name and last initial, rough area, listings and condition. Never your email or phone."],
                ["The two of you", "Pickup details and your loan's chat. Not even admins can read it."],
                ["Emails", "Say what changed and link back here. They never copy messages, notes or addresses."],
              ].map(([who, what]) => (
                <div key={who} className="grid grid-cols-[8.5rem_1fr] gap-4 border-t-2 border-dashed border-manila/30 pt-4">
                  <dt className="stamp pt-1 text-tag">{who}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-8">
              <JoinCta tone="primary" />
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
