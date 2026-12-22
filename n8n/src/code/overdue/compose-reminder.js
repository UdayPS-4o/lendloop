// Friendly, specific, minimal: first name, tool, how late, link back.
// Same look as the event emails, with a red tag.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const community = r.community || 'LendLoop';
const days = r.daysOverdue === 1 ? '1 day' : r.daysOverdue + ' days';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="background:#fafaf9;padding:28px 12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
  '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e7e7e4;border-radius:14px">' +
  '<div style="border-bottom:1px solid #e7e7e4;padding:16px 24px;color:#18181b;font-weight:600;font-size:15px">' + esc(community) + '</div>' +
  '<div style="padding:24px">' +
  '<div style="display:inline-block;background:#fdecec;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:600;color:#a61b1b">' + esc(days) + ' overdue</div>' +
  '<p style="font-size:15px;line-height:1.6;color:#3f3f46;margin:18px 0 6px">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:16px;line-height:1.6;color:#18181b;margin:0 0 24px">The <b>' + esc(r.tool.name) + '</b> you borrowed was due back on <b>' + esc(r.dueDate) + '</b>. Please drop it back as soon as you can — once the lender marks it returned, these reminders stop.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Message the lender →</a>' +
  '</div>' +
  '<div style="border-top:1px solid #e7e7e4;padding:14px 24px;font-size:12px;line-height:1.5;color:#61646b">One reminder a day while the loan is overdue. Arrange the return in the loan’s conversation.</div>' +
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
