// A calm heads-up, not a nag: first name, tool, the due date, link back.
// Same look as the other emails.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const community = r.community || 'LendLoop';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="background:#fafaf9;padding:28px 12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
  '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7e7e4;border-radius:14px">' +
  '<div style="border-bottom:1px solid #e7e7e4;padding:16px 24px;color:#18181b;font-weight:600;font-size:15px">' + esc(community) + '</div>' +
  '<div style="padding:24px">' +
  '<div style="display:inline-block;background:#fef3e2;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:600;color:#92400e">Due back tomorrow</div>' +
  '<p style="font-size:15px;line-height:1.6;color:#3f3f46;margin:18px 0 6px">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:16px;line-height:1.6;color:#18181b;margin:0 0 24px">A quick heads-up: the <b>' + esc(r.tool.name) + '</b> you borrowed is due back tomorrow, <b>' + esc(r.dueDate) + '</b>. Arrange the handover with the lender so it gets home on time.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Open the loan →</a>' +
  '</div>' +
  '<div style="border-top:1px solid #e7e7e4;padding:14px 24px;font-size:12px;line-height:1.5;color:#61646b">You get this once per loan. Turn it off any time in Settings → Emails.</div>' +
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
