import { Wordmark } from "@/components/layout/Wordmark";
import { HeroBoard, PublicCatalogue, SignInCta } from "./landing";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Wordmark />
        <SignInCta compact />
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pb-16 pt-6 lg:grid-cols-[1.05fr_1fr] lg:pt-12">
          <div>
            <p className="stamp mb-5 inline-flex items-center gap-2 text-shop">
              <span className="size-1.5 rounded-full bg-tag" /> A shared shed for your street
            </p>
            <h1 className="font-stencil text-[clamp(3rem,7.2vw,5.6rem)] font-black uppercase leading-[0.88] tracking-[0.01em] text-ink">
              Borrow what
              <br /> you need.
              <br />
              <span className="text-shop">Lend what</span>
              <br />
              <span className="text-shop">you don&apos;t.</span>
            </h1>
            <p className="mt-7 max-w-[30rem] text-[17px] leading-relaxed text-ink-soft">
              List the drill that lives in your garage, borrow a ladder for Saturday, and get a friendly nudge
              when something&apos;s due back. No rental fees, just neighbours.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <SignInCta />
              <a href="#board" className="text-sm font-semibold text-ink-soft underline decoration-hole underline-offset-4 hover:text-ink">
                See what&apos;s on the board
              </a>
            </div>
          </div>
          <HeroBoard />
        </section>

        <section id="board" className="border-y border-line bg-panel/70">
          <div className="mx-auto w-full max-w-6xl px-5 py-14">
            <PublicCatalogue />
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="font-display text-3xl font-extrabold tracking-wide">How a loan works</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              ["List it", "Add a tool with its condition and a short description. Only signed-in neighbours see who's lending."],
              ["Request dates", "Pick a date range. The lender approves or declines, and you both get an email either way."],
              ["Hand it back", "The lender marks it returned. If it's late, LendLoop sends the borrower a daily reminder."],
            ].map(([title, body], i) => (
              <li key={title} className="relative rounded-2xl border border-line bg-panel p-6">
                <span className="stamp text-ink-faint">Step {i + 1}</span>
                <p className="mt-2 font-display text-2xl font-bold tracking-wide">{title}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-ink-faint">
          <span>LendLoop — a neighbourhood tool library.</span>
          <span>Lenders&apos; names and contact details are only shown to signed-in neighbours.</span>
        </div>
      </footer>
    </div>
  );
}
