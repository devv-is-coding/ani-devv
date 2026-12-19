export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-ink-800/80">
      <div className="mx-auto max-w-7xl px-4 py-10 text-sm text-fg-subtle">
        <p className="max-w-2xl">
          <strong className="font-semibold text-fg-muted">anidevv</strong> is a
          discovery and tracking site. We index metadata and link out to the
          services that legally license each title — we do not host or stream
          video.
        </p>
        <p className="mt-4 text-xs">
          Metadata from{" "}
          <a
            href="https://anilist.co"
            target="_blank"
            rel="noopener noreferrer"
            className="text-fg-muted underline decoration-dotted underline-offset-2 transition-colors hover:text-cyber-300"
          >
            AniList
          </a>
          . Artwork and trademarks belong to their respective owners.
        </p>
      </div>
    </footer>
  );
}
