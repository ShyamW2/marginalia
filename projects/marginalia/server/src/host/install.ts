import { setHost } from "@marginalia/core/platform/host.js";
import { dbSecrets } from "./dbSecrets.js";
import { nodeCanvas } from "./nodeCanvas.js";
import { nodeFiles } from "./nodeFiles.js";
import { nodeHash } from "./nodeHash.js";
import { nodeProviders } from "./providers.js";

setHost({
  files: nodeFiles,
  canvas: nodeCanvas,
  hash: nodeHash,
  secrets: dbSecrets,
  platform: { capabilities: () => ({ audio: true, cliProviders: true, vault: true, vaultPicker: false, editMenu: true, fullscreen: true }) },
  providers: nodeProviders,
  // Imported on first use: loading the audio cache here would fix its directory
  // before a test could point it somewhere else.
  forgetResource: async (resourceId) => (await import("../audio/render.js")).deleteResourceAudioCache(resourceId),
});
