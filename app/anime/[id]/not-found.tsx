import Link from "next/link";

export default function AnimeNotFound() {
  return (
    <div className="py-24 text-center">
      <p className="font-jp text-sm tracking-[0.2em] text-sakura-400">
        見つかりません
      </p>
      <h1 className="mt-3 font-display text-3xl font-bold">
        We couldn&apos;t find that title
      </h1>
      <p className="mx-auto mt-3 max-w-md text-sm text-fg-muted">
        It may have been removed from the metadata source, or the link might be
        wrong.
      </p>
      <Link
        href="/"
        className="mt-8 inline-block rounded-full bg-gradient-to-r from-sakura-500 to-iris-500 px-6 py-2.5 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5"
      >
        Back to discover
      </Link>
    </div>
  );
}
