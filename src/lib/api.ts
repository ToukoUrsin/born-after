import { docxText, UnsupportedFile } from "@/lib/docx";
import type { CheckResult, Company, LetterInput, Stats } from "@shared/types";

const RULES_ONLY = "born-after.rulesOnly";
export const getRulesOnly = () => {
  try {
    return localStorage.getItem(RULES_ONLY) === "1";
  } catch {
    return false;
  }
};
export const setRulesOnly = (on: boolean) => {
  try {
    localStorage.setItem(RULES_ONLY, on ? "1" : "0");
  } catch {
    /* private mode: the choice lasts for this page only */
  }
};

export async function checkLetters(letters: LetterInput[], rulesOnly = getRulesOnly()): Promise<CheckResult[]> {
  // The server takes at most 200 letters per request: a bigger drop goes in batches.
  if (letters.length > 200) {
    const out: CheckResult[] = [];
    for (let i = 0; i < letters.length; i += 200) out.push(...(await checkLetters(letters.slice(i, i + 200), rulesOnly)));
    return out;
  }
  const res = await fetch("/api/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ letters, rulesOnly }),
  });
  if (res.status === 400) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Nothing to check.");
  if (!res.ok) throw new Error(`The checker answered ${res.status}. Try again in a moment.`);
  return res.json();
}

export async function searchCompany(q: string, signal?: AbortSignal): Promise<Company[]> {
  const res = await fetch(`/api/company?q=${encodeURIComponent(q)}`, { signal });
  return res.ok ? res.json() : [];
}

export async function getStats(): Promise<Stats | null> {
  try {
    const res = await fetch("/api/stats");
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** Text from a dropped file: PDF text layer, OCR for images, Word .docx, plain text. Anything else throws UnsupportedFile. */
export async function fileText(file: File, onStatus: (s: string) => void): Promise<string> {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    onStatus(`Reading ${file.name}`);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      pages.push(
        content.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join(""),
      );
    }
    const text = pages.join("\n").trim();
    if (text.length > 40) return text;
    onStatus(`${file.name} has no text layer; it needs a photo or scan of the page`);
    return text;
  }
  if (file.type.startsWith("image/")) {
    onStatus(`Reading ${file.name} (text recognition, first time takes a few seconds)`);
    const { createWorker } = await import("tesseract.js");
    // A damaged image makes the worker throw; report it as a skipped file instead of a page error.
    const w = await createWorker("eng", undefined, { errorHandler: () => {} });
    try {
      const { data } = await w.recognize(file);
      return data.text;
    } catch {
      throw new UnsupportedFile("the image could not be read (damaged or not really an image)");
    } finally {
      await w.terminate().catch(() => {});
    }
  }
  if (name.endsWith(".docx")) {
    onStatus(`Reading ${file.name}`);
    return docxText(await file.arrayBuffer());
  }
  if (file.type.startsWith("text/") || /\.(txt|text|eml|md|csv)$/.test(name)) return file.text();
  throw new UnsupportedFile(name.endsWith(".doc") ? "an old Word .doc file: save it as .docx or PDF" : "not a PDF, photo, Word .docx or text file");
}
