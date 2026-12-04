export function parseReplyCommand(text: string) {
  // Only a command at the start of the new reply counts; never scan quoted mail.
  const lines = text.replace(/\r\n/g, "\n").trim().split("\n");
  const match = /^(ACCEPT|DECLINE|REJECT)(?:\s*(?::|-)\s*(.*))?$/i.exec(lines[0] || "");
  if (!match) throw Error("Reply with ACCEPT: your remarks or DECLINE: your remarks on the first line.");
  const unquoted: string[] = [match[2] || ""];
  for (const line of lines.slice(1)) {
    if (!line.trim() && unquoted.some((value) => value.trim())) break;
    if (/^\s*(>|On .+wrote:|From:|Sent:|To:|Subject:|--\s*$|_{3,}|-{3,}|Begin forwarded message:)/i.test(line)) break;
    unquoted.push(line);
  }
  const remarks = unquoted.join("\n").trim();
  if ((match[1].toUpperCase() !== "ACCEPT" && !remarks) || remarks.length > 2000) throw Error("Please add remarks of 1 to 2,000 characters after ACCEPT: or DECLINE:.");
  if (/^(ACCEPT|DECLINE|REJECT)\s*[:-]/im.test(remarks)) throw Error("Please include just one decision in your reply.");
  return { status: match[1].toUpperCase() === "ACCEPT" ? "accepted" as const : "declined" as const, remarks };
}

export function hasTrustedSenderAuthentication(authenticationResult: string, sender: string, trustedServer: string) {
  const normalized = authenticationResult.replace(/\r?\n[ \t]+/g, " ").replace(/^Authentication-Results:\s*/i, "");
  if (normalized.split(";")[0].trim().toLowerCase() !== trustedServer.toLowerCase()) return false;
  const senderDomain = sender.split("@")[1]?.toLowerCase();
  const domain = /\bheader\.from\s*=\s*([^\s;]+)/i.exec(normalized)?.[1].toLowerCase();
  return Boolean(senderDomain && domain === senderDomain && /\bdmarc\s*=\s*pass\b/i.test(normalized));
}
