import * as v from "valibot";
import { createStore } from "@ink/store";

const settings = v.object({
  playNext: v.optional(v.boolean(), false),
  deleteDownloads: v.optional(v.picklist(["manual", "finished"]), "manual"),
});

export const playbackSettings = createStore<v.InferOutput<typeof settings>>({
  key: "podcasts.playback",
  version: 1,
  initial: { playNext: false, deleteDownloads: "manual" },
  decode: v.parser(settings),
});
