declare module "virtual:verge-runtime" {
  export const runtimes: Record<"en" | "me", unknown>;
}

interface Window {
  /** Present when the page runs as an artifact on claude.ai, where normal downloads are blocked. */
  claude?: { use(name: "downloads"): Promise<{ save(file: { filename: string; data: string }): Promise<unknown> } | null> };
}
