# Connecting a streaming provider

Watching an episode is four separate jobs. Each has its own interface in
[`lib/streaming/types.ts`](../lib/streaming/types.ts), so one can change without the others.

| Job | Interface | Active now |
|---|---|---|
| Which title is this? | `AnimeSource` (`lib/anime/source.ts`) | AniList |
| Which episodes exist? | `EpisodeProvider` | AniList episode titles, your own streams |
| Where does episode N play? | `StreamProvider` | Your own streams. Official YouTube playlists when switched on |
| Extra captions for episode N | `SubtitleProvider` | None. Your own streams carry their own |

The player only receives a `PlayableSource`. It never knows which provider it came from.

**Connect only sources this site is allowed to stream**: your own files, streams you
license, or a rights holder's official player. `.ai/rules/architecture.md` sets this limit.

## Where to connect one

1. Add a file in `lib/streaming/providers/` that implements the interface.
2. Add it to the list in [`lib/streaming/registry.ts`](../lib/streaming/registry.ts). This is the
   only existing file that changes. The order in the list is the order viewers see.

```ts
// lib/streaming/providers/example.ts
import type { StreamProvider } from "../types";

export const example: StreamProvider = {
  id: "example",
  async getSources(anime, episode) {
    // Ask your licensed service for this title and episode.
    // Return [] when it doesn't have it. Don't throw for that.
    return [];
  },
};
```

What to know when writing one:

- `anime` has both the AniList id (`anime.id`) and the MyAnimeList id (`anime.idMal`), which most
  catalogues can be matched by.
- A provider runs on the server. Keep its keys in normal environment variables, never in
  `NEXT_PUBLIC_*` ones.
- Cache slow lookups with `use cache`, as `owned.ts` does. Don't cache stream addresses past
  their expiry time.
- Check the response before using it. Throw when the service is broken: the error is logged, and the
  other providers still work.
- The browser fetches the stream itself, so the stream's host must allow your site (CORS) for HLS.
  Subtitle files need it too.
- DRM-protected streams aren't supported by the player.

## The providers that exist

### Your own streams (`owned`)

Rows in the `stream_sources` table in Supabase. Add them in the dashboard's table editor; the site can
only read them. They appear within a few minutes.

| Column | Meaning |
|---|---|
| `anime_id` | AniList id, the number in `/anime/<id>` |
| `anime_title` | For your own reference |
| `episode` | Episode number |
| `label` | Name in the source picker |
| `kind` | `hls` (an `.m3u8` address) or `mp4` |
| `audio` | `sub`, `dub` or empty. Shown as a label in the episode list |
| `url` | Must start with `https://` |
| `subtitles` | `[{"language":"en","label":"English","url":"https://….vtt"}]` |
| `license_basis` | Why you may stream it. Required, and never sent to visitors |
| `enabled` | Turn off to hide it |

### Official YouTube playlists (`youtube`)

Off by default. Set `STREAM_YOUTUBE=on` to use it. Some rights holders, such as Muse Asia and Ani-One
Asia, publish full episodes on YouTube, and AniList links to those playlists. They play in YouTube's
own player, with its ads and country limits. The channel decides whether a video may be embedded.

There is no YouTube API key, so the server can't see inside a playlist. The player finds the episode by
reading video titles, and tells the viewer when it isn't there.

### Sample films (`samples`)

For testing the player. Set `STREAM_SAMPLES=on` in development. Production builds ignore it. The films are
Creative Commons, and the page says they aren't the anime.
