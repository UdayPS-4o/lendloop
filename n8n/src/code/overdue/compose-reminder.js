// Friendly, specific, minimal: first name, tool, how late, link back.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const days = r.daysOverdue === 1 ? '1 day' : r.daysOverdue + ' days';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;background:#eceee9;padding:32px">' +
  '<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #d2d7cf">' +
  '<div style="font-weight:700;font-size:18px;color:#24503a;margin-bottom:24px">↻ LendLoop</div>' +
  '<h1 style="font-size:22px;margin:0 0 12px;color:#17211b">A friendly nudge</h1>' +
  '<p style="font-size:15px;line-height:1.6;color:#46524a">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:15px;line-height:1.6;color:#46524a">The <b>' + esc(r.tool.name) + '</b> you borrowed was due back on <b>' + esc(r.dueDate) + '</b> (' + esc(days) + ' ago). Please drop it back as soon as you can — the lender marks it returned in the app, and these reminders stop.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#24503a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;margin-top:12px">Open the loan</a>' +
  '</div></div>';
return {
  json: {
    idempotencyKey: r.idempotencyKey,
    channel: r.borrower.email ? 'email' : 'log',
    to: r.borrower.email,
    subject: line('Reminder: the ' + r.tool.name + ' is ' + days + ' overdue'),
    text: 'Hi ' + r.borrower.firstName + ',\n\nThe ' + r.tool.name + ' you borrowed was due back on ' + r.dueDate + ' (' + days + ' ago). Please drop it back as soon as you can — the reminders stop once the lender marks it returned.\n\n' + url + '\n\n— LendLoop',
    html,
  },
};
