import packageMetadata from "../package.json" with { type: "json" };

export const SERVER_VERSION = packageMetadata.version;
