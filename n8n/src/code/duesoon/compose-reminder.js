// A calm heads-up, not a nag: first name, tool, the due date, link back.
// Same look as the other emails.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const community = r.community || 'LendLoop';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="background:#e9dfc8;padding:28px 12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
  '<div style="max-width:520px;margin:0 auto;background:#fffaf0;border:3px solid #141414">' +
  '<div style="background:#141414;border-bottom:5px solid #ffd21f;padding:14px 22px;color:#ffd21f;font-weight:900;letter-spacing:.14em;font-size:13px;text-transform:uppercase">' + esc(community) + '</div>' +
  '<div style="padding:26px 22px 22px">' +
  '<div style="display:inline-block;background:#ffd21f;border:2px solid #141414;padding:3px 10px;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#141414">Due back tomorrow</div>' +
  '<p style="font-size:15px;line-height:1.6;color:#2b2722;margin:18px 0 6px">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:16px;line-height:1.6;color:#141414;margin:0 0 24px">A quick heads-up: the <b>' + esc(r.tool.name) + '</b> you borrowed is due back tomorrow, <b>' + esc(r.dueDate) + '</b>. Arrange the handover with the lender so it gets home on time.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#ffd21f;color:#141414;text-decoration:none;padding:12px 20px;border:2px solid #141414;font-weight:800">Open the loan →</a>' +
  '</div>' +
  '<div style="border-top:2px dashed #c49a63;padding:14px 22px;font-size:12px;line-height:1.5;color:#6b6157">You get this once per loan. Turn it off any time in Settings → Emails.</div>' +
  '</div></div>';
return {
  json: {
    idempotencyKey: r.idempotencyKey,
    channel: r.borrower.email ? 'email' : 'log',
    to: r.borrower.email,
    subject: line('Heads-up: the ' + r.tool.name + ' is due back tomorrow'),
    text: 'Hi ' + r.borrower.firstName + ',\n\nA quick heads-up: the ' + r.tool.name + ' you borrowed is due back tomorrow, ' + r.dueDate + '. Arrange the handover with the lender so it gets home on time.\n\nOpen the loan: ' + url + '\n\nYou get this once per loan. Turn it off any time in Settings → Emails.\n\n— ' + community,
    html,
  },
};
