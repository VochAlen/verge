import type { NextConfig } from "next";

// The repository root has its own lockfile, so name this folder as the project root.
const config: NextConfig = { turbopack: { root: import.meta.dirname } };

export default config;
