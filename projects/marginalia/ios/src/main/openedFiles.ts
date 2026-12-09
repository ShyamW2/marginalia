/**
 * Books opened into the app from outside it (native/App/App/OpenedFilesPlugin.swift):
 * fetched from Capacitor's file URL and offered to the library, which imports
 * them exactly as its own import button does (web/src/library/externalImports.ts).
 *
 * The Desk is where an import shows its progress, so an opened book brings the
 * reader there. A file waits in externalImports until the Desk has mounted.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { offerFiles } from "../../../web/src/library/externalImports.ts";

interface OpenedFile {
  path: string;
  name: string;
}

interface OpenedFilesPlugin {
  takePending(): Promise<{ files: OpenedFile[] }>;
  discard(options: { path: string }): Promise<void>;
  addListener(event: "opened", listener: () => void): Promise<unknown>;
}

const plugin = registerPlugin<OpenedFilesPlugin>("MarginaliaOpenedFiles");

async function take(): Promise<void> {
  const { files } = await plugin.takePending();
  if (files.length === 0) return;
  const loaded: File[] = [];
  for (const { path, name } of files) {
    try {
      const blob = await (await fetch(Capacitor.convertFileSrc(path))).blob();
      loaded.push(new File([blob], name, { type: blob.type }));
    } catch (err) {
      console.error(`could not read opened file ${name}`, err);
    } finally {
      void plugin.discard({ path });
    }
  }
  if (location.pathname !== "/") {
    // react-router's BrowserRouter follows popstate.
    history.pushState(null, "", "/");
    dispatchEvent(new PopStateEvent("popstate"));
  }
  offerFiles(loaded);
}

export function watchOpenedFiles(): void {
  if (!Capacitor.isNativePlatform()) return;
  void plugin.addListener("opened", () => void take());
  void take();
}
