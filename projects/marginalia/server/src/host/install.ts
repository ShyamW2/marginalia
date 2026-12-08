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
  platform: { capabilities: () => ({ audio: true, cliProviders: true, vault: true }) },
  providers: nodeProviders,
});
