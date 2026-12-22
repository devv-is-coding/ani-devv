import { contactEmail } from "@/lib/site";

/** The words, then the address to write to. Nothing without an address. */
export function Contact({ children, className = "" }: { children: string; className?: string }) {
  const email = contactEmail();
  if (!email) return null;
  return (
    <p className={className}>
      {children}{" "}
      <a
        href={`mailto:${email}`}
        className="inline-flex min-h-8 items-center break-all font-semibold text-fg-muted underline underline-offset-4 hover:text-fg pointer-coarse:min-h-11"
      >
        {email}
      </a>
    </p>
  );
}
