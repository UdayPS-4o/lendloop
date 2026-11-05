// Friendly, specific, minimal: first name, tool, how late, link back.
// Same shop-floor look as the event emails.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const community = r.community || 'LendLoop';
const days = r.daysOverdue === 1 ? '1 day' : r.daysOverdue + ' days';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="background:#e9dfc8;padding:28px 12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
  '<div style="max-width:520px;margin:0 auto;background:#fffaf0;border:3px solid #141414">' +
  '<div style="background:#141414;border-bottom:5px solid #d7261e;padding:14px 22px;color:#ffd21f;font-weight:900;letter-spacing:.14em;font-size:13px;text-transform:uppercase">' + esc(community) + '</div>' +
  '<div style="padding:26px 22px 22px">' +
  '<div style="display:inline-block;background:#d7261e;border:2px solid #141414;padding:3px 10px;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#fff">' + esc(days) + ' overdue</div>' +
  '<p style="font-size:15px;line-height:1.6;color:#2b2722;margin:18px 0 6px">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:16px;line-height:1.6;color:#141414;margin:0 0 24px">The <b>' + esc(r.tool.name) + '</b> you borrowed was due back on <b>' + esc(r.dueDate) + '</b>. Please drop it back as soon as you can — once the lender marks it returned, these reminders stop.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#ffd21f;color:#141414;text-decoration:none;padding:12px 20px;border:2px solid #141414;font-weight:800">Message the lender →</a>' +
  '</div>' +
  '<div style="border-top:2px dashed #c49a63;padding:14px 22px;font-size:12px;line-height:1.5;color:#6b6157">One reminder a day while the loan is overdue. Arrange the return in the loan’s conversation.</div>' +
  '</div></div>';
return {
  json: {
    idempotencyKey: r.idempotencyKey,
    channel: r.borrower.email ? 'email' : 'log',
    to: r.borrower.email,
    subject: line('Reminder: the ' + r.tool.name + ' is ' + days + ' overdue'),
    text: 'Hi ' + r.borrower.firstName + ',\n\nThe ' + r.tool.name + ' you borrowed was due back on ' + r.dueDate + ' (' + days + ' ago). Please drop it back as soon as you can — the reminders stop once the lender marks it returned.\n\nMessage the lender: ' + url + '\n\n— ' + community,
    html,
  },
};
