/** Several letters pasted at once: split on a line of "---", or before each repeated letter heading with its letterhead. */
export function splitLetters(text: string): string[] {
  const byRule = text.split(/\n\s*-{3,}\s*\n/).map((t) => t.trim()).filter(Boolean);
  if (byRule.length > 1) return byRule;
  const H = /^[ \t]*(experience\s+(letter|certificate)|relieving\s+(letter|cum\s+experience\s+letter)|service\s+certificate|to\s+whom(so)?ever\s+it\s+may\s+concern)[ \t:.]*$/gim;
  const heads = [...text.matchAll(H)].map((m) => m.index!);
  if (heads.length < 2 || (text.match(/\bcertify\s+that\b/gi) ?? []).length < 2) return [text];
  // Each letter starts at the blank line before its heading's letterhead block (up to three lines above the heading).
  const cuts = heads.slice(1).map((h) => {
    // Walk up from the heading over blank lines and a short letterhead block (name, address, date), stopping at a
    // sign-off ("Authorised Signatory", "For X Ltd", "HR") of the letter before.
    const lines = text.slice(0, h).split("\n");
    let i = lines.length - 1, cut = h, taken = 0;
    while (i >= 0 && taken < 4) {
      const l = lines[i]!.trim();
      if (!l) { i--; continue; }
      if (l.length > 70 || /^(for\s|authori[sz]ed|signatory|hr\b|human\s+resources|regards|sincerely|yours)/i.test(l) || /[.;]$/.test(l) && !/^date/i.test(l)) break;
      cut = lines.slice(0, i).join("\n").length; taken++; i--;
    }
    return cut;
  });
  const parts: string[] = [];
  let at = 0;
  for (const c of cuts) { parts.push(text.slice(at, c)); at = c; }
  parts.push(text.slice(at));
  return parts.map((t) => t.trim()).filter(Boolean);
}
