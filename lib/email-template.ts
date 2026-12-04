export function escapeEmailHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function emailTemplate({ heading, message, button, url, note }: { heading: string; message: string; button: string; url: string; note: string }) {
  const link = new URL(url);
  if (!["https:", "http:"].includes(link.protocol)) throw Error("Invalid email link.");
  const escape = escapeEmailHtml;
  return {
    text: `Dhaga | A thread of care\n\n${heading}\n\n${message}\n\n${button}: ${link.toString()}\n\n${note}\n\nDhaga - Kohinoor employee and family support`,
    html: `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><title>${escape(heading)}</title></head><body style="margin:0;padding:24px 12px;background:#f4f6f2;font-family:Arial,Helvetica,sans-serif;color:#293f34"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:white;border:1px solid #dfe5d8;border-radius:16px"><tr><td style="padding:32px"><p style="margin:0 0 8px;font-size:24px;font-weight:bold;color:#395b49">Dhaga</p><p style="margin:0 0 32px;font-size:13px;color:#637365">A thread of care.</p><h1 style="margin:0 0 16px;font-size:24px;line-height:1.35">${escape(heading)}</h1><p style="margin:0 0 24px;font-size:16px;line-height:1.7">${escape(message)}</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#395b49" style="border-radius:8px"><a href="${escape(link.toString())}" style="display:inline-block;padding:15px 24px;font-size:16px;font-weight:bold;color:white;text-decoration:none">${escape(button)}</a></td></tr></table><p style="margin:24px 0 0;font-size:13px;line-height:1.7;color:#637365">${escape(note)}</p><p style="margin:24px 0 8px;font-size:12px;color:#637365">Button not working? Copy this link into your browser:</p><p style="margin:0;word-break:break-all;font-size:12px;line-height:1.6"><a href="${escape(link.toString())}" style="color:#395b49">${escape(link.toString())}</a></p></td></tr><tr><td style="padding:20px 32px;border-top:1px solid #e7ebe3;font-size:12px;line-height:1.7;color:#637365">Kohinoor employee and family support<br>Private support, one conversation at a time.</td></tr></table></td></tr></table></body></html>`,
  };
}
