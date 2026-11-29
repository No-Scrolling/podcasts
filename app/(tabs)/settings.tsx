import { app, Screen, Button, Toggle, Text, ErrorState, LoadingState, useSnapshot, useAction } from "ink";
import { appearance, hideImages } from "../../lib/appearance";
import { playbackSettings } from "../../lib/playback-settings";
export default function Settings() {
  const images = useSnapshot(hideImages);
  const saveImages = useAction((hidden: boolean) => hideImages.set(hidden));
  const saved = useSnapshot(appearance);
  const save = useAction((invert: boolean) => appearance.set(invert ? "light" : "dark"));
  const playback = useSnapshot(playbackSettings);
  const savePlayNext = useAction((playNext: boolean) => playbackSettings.update(current => ({ ...current, playNext })));
  return <Screen title={`Settings (v${app.version})`}>
    {saved.status === "loading" ? <LoadingState /> : saved.status === "error"
      ? <ErrorState message={saved.error.message} onRetry={() => { void appearance.get(); }} />
      : <Toggle label="Invert Colours" value={saved.data === "light"} onChange={save.run} />}
    {save.status === "error" && <Text>{save.error.message}</Text>}
    {images.status === "loading" ? <LoadingState /> : images.status === "error"
      ? <ErrorState message={images.error.message} onRetry={() => { void hideImages.get(); }} />
      : <Toggle label="Hide images" value={images.data} onChange={saveImages.run} />}
    {saveImages.status === "error" && <Text>{saveImages.error.message}</Text>}
    {playback.status === "loading" ? <LoadingState /> : playback.status === "error"
      ? <ErrorState message={playback.error.message} onRetry={() => { void playbackSettings.get(); }} />
      : <Toggle label="Play next episode" value={playback.data.playNext} onChange={savePlayNext.run} />}
    {savePlayNext.status === "error" && <Text>{savePlayNext.error.message}</Text>}
    <Button href="/settings/downloads">Downloads</Button>
  </Screen>;
}
