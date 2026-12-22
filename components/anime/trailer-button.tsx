"use client";

import { useRef, useState } from "react";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useOnLeave } from "@/lib/hooks/use-on-leave";

/** Plays the official trailer over the page. YouTube loads only once it's opened. */
export function TrailerButton({ videoId, title }: { videoId: string; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useOnLeave(() => {
    dialogRef.current?.close();
    setOpen(false);
  });

  return (
    <>
      <button
        type="button"
        className={button("secondary")}
        onClick={() => {
          setOpen(true);
          dialogRef.current?.showModal();
        }}
      >
        <Icon name="play" />
        Trailer
      </button>
      <dialog
        ref={dialogRef}
        aria-label={`Trailer for ${title}`}
        onClose={() => setOpen(false)}
        // A click on the backdrop lands on the dialog itself.
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
        className="m-auto w-[min(64rem,calc(100vw-2rem),calc((100svh-6rem)*16/9))] max-w-none bg-transparent text-fg"
      >
        <div className="flex justify-end pb-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className={button("secondary", "sm")}
          >
            <Icon name="close" className="size-4" />
            Close
          </button>
        </div>
        <div className="aspect-video bg-black">
          {open ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
              title={`Trailer for ${title}`}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              className="size-full"
            />
          ) : null}
        </div>
      </dialog>
    </>
  );
}
