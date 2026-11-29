// Browser versions of the app's Android adapters (android/kotlin/).

// Shows the demo starts with starred. Once a visitor changes their shows, theirs are kept.
const STARRED = [
  { id: "304557271", title: "Triforce!", author: "Pickaxe", feed: "https://feeds.megaphone.fm/NSR9016694791",
    artwork: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/49/4f/01/494f016a-c1a1-446e-8949-fa2c365e986d/mza_2937983990510882489.jpeg/600x600bb.jpg" },
  { id: "1296350485", title: "Darknet Diaries", author: "Jack Rhysider", feed: "https://podcast.darknetdiaries.com",
    artwork: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/3a/80/a7/3a80a7db-5620-f77b-9935-016e61cc2fbc/mza_9399859904175514567.jpg/600x600bb.jpg" },
];

export default function podcastModules({ NativeError, proxyFetch, emit, modules }) {
  void modules.store.get({ key: "podcasts.shows" }).then(saved => saved === "null"
    && modules.store.replace({ key: "podcasts.shows", version: 1, value: JSON.stringify(STARRED) }));
  const catalogues = new Map();
  const remember = catalogue => {
    catalogues.delete(catalogue.show.id);
    catalogues.set(catalogue.show.id, catalogue);
    while (catalogues.size > 8) catalogues.delete(catalogues.keys().next().value);
  };
  const failure = message => new NativeError("unexpected", message, true);

  function page(catalogue, after) {
    const episodes = catalogue.episodes;
    let start = 0;
    if (after) {
      start = episodes.findIndex(episode => episode.guid === after) + 1;
      if (!start) throw failure("The episode list changed. Reopen this show to refresh it.");
    }
    const end = Math.min(start + 24, episodes.length);
    return JSON.stringify({
      items: episodes.slice(start, end), total: episodes.length, updatedAt: catalogue.updatedAt,
      next: end < episodes.length ? episodes[end - 1].guid : null,
    });
  }

  function descriptionParts(html) {
    const document = new DOMParser().parseFromString(html.replaceAll("⁠", ""), "text/html");
    const parts = [];
    const push = (text, href) => {
      if (!text) return;
      const last = parts.at(-1);
      if (!href && last && !last.href) last.text += text;
      else parts.push(href ? { text, href } : { text });
    };
    const blocks = new Set(["P", "DIV", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);
    const walk = node => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          // Link bare URLs in plain text, as Linkify does.
          const text = child.textContent.replace(/\s+/g, " ");
          let cursor = 0;
          for (const match of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g)) {
            push(text.slice(cursor, match.index));
            push(match[0], match[0]);
            cursor = match.index + match[0].length;
          }
          push(text.slice(cursor));
        } else if (child.nodeName === "BR") push("\n");
        else if (child.nodeName === "A" && /^https?:/i.test(child.getAttribute("href") ?? "")) push(child.textContent, child.getAttribute("href"));
        else {
          walk(child);
          if (blocks.has(child.nodeName)) push("\n\n");
        }
      }
    };
    walk(document.body);
    if (parts.length) {
      parts[0].text = parts[0].text.trimStart();
      parts.at(-1).text = parts.at(-1).text.trimEnd();
    }
    return parts.filter(part => part.text);
  }

  async function fetchEpisodes(address, signal, detailId) {
    const response = await proxyFetch(address, { signal });
    if (response.status < 200 || response.status > 299) throw failure(`Could not load podcast (${response.status})`);
    const xml = new DOMParser().parseFromString(await new Response(response.body).text(), "application/xml");
    const channel = xml.documentElement?.nodeName === "rss" ? [...xml.documentElement.children].find(node => node.nodeName === "channel") : null;
    if (!channel) throw failure("This show has an unsupported feed");
    const episodes = [], ids = new Set();
    for (const element of channel.children) {
      if (element.nodeName !== "item") continue;
      const item = {};
      const fields = {};
      for (const field of element.children) {
        const name = field.nodeName;
        if (name === "enclosure") item.audio ??= field.getAttribute("url");
        else if (name === "itunes:image") item.artwork = field.getAttribute("href");
        else if (["guid", "title", "pubDate", "itunes:duration"].includes(name)) item[name] = field.textContent.trim();
        else if (detailId && ["description", "content:encoded", "itunes:summary"].includes(name)) fields[name] = field.textContent.trim();
      }
      const audio = item.audio ?? "";
      const id = item.guid || audio;
      if (!/^https?:\/\//.test(audio) || ids.has(id)) continue;
      ids.add(id);
      item.guid = id;
      if (detailId !== undefined) {
        if (id !== detailId) continue;
        item.description = descriptionParts(fields["content:encoded"] || fields.description || fields["itunes:summary"] || "");
        return [item];
      }
      episodes.push(item);
    }
    const time = episode => Date.parse(episode.pubDate ?? "") || 0;
    return episodes.sort((first, second) => time(second) - time(first));
  }

  const idle = { mode: "off", minutes: 0, remainingMs: 0 };
  return {
    "podcast-feeds": {
      async "cached-show"({ id }) { return JSON.stringify(catalogues.get(id)?.show ?? null); },
      async cached({ id, after }) {
        const catalogue = catalogues.get(id);
        return catalogue ? page(catalogue, after) : "null";
      },
      async page({ id, after }) {
        const catalogue = catalogues.get(id);
        if (!catalogue) throw failure("Reopen this show to load its episodes");
        return page(catalogue, after);
      },
      async load({ show }, { signal }) {
        const catalogue = { show, episodes: await fetchEpisodes(show.feed, signal), updatedAt: Date.now() };
        remember(catalogue);
        return page(catalogue, "");
      },
      async details({ id, url }, { signal }) {
        const [episode] = await fetchEpisodes(url, signal, id);
        if (!episode) throw failure("Episode not found in this show's feed");
        return JSON.stringify(episode);
      },
      async next({ show, id, finished }, { signal }) {
        const episodes = catalogues.get(show.id)?.episodes ?? await fetchEpisodes(show.feed, signal);
        const index = episodes.findIndex(episode => episode.guid === id);
        const skipped = new Set(finished);
        return JSON.stringify(index < 0 ? null : episodes.slice(index + 1).find(episode => !skipped.has(episode.guid)) ?? null);
      },
    },
    // Episodes stream in the browser; there is nowhere durable to keep downloads.
    "podcast-downloads": {
      async activate(_payload, { controller }) {
        queueMicrotask(() => emit(controller, { revision: 0, items: [] }));
        return "null";
      },
      async deactivate() { return "null"; },
      async state() { return JSON.stringify({ revision: 0, items: [] }); },
      async metadata() { return "[]"; },
      async start() { throw new NativeError("unavailable", "Downloads are not available in the browser"); },
      async remove() { return "null"; },
    },
    "podcast-sleep-timer": {
      async state() { return JSON.stringify(idle); },
      async "can-autoplay"() { return "true"; },
      async resume() { return "null"; },
      async set() { throw new NativeError("unavailable", "The sleep timer is not available in the browser"); },
    },
  };
}
