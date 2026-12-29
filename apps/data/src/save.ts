const downloads = window.claude?.use("downloads").catch(() => null);

/** Saves a file, or copies the text where the page may not save. */
export async function save(filename: string, text: string): Promise<"saved" | "copied" | "failed"> {
  if (!downloads) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return "saved";
  }
  try {
    const api = await downloads;
    if (api) { await api.save({ filename, data: text }); return "saved"; }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch { return "failed"; }
}
