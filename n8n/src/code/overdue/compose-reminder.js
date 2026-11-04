// Friendly, specific, minimal: first name, tool, how late, link back.
const r = $json;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const days = r.daysOverdue === 1 ? '1 day' : r.daysOverdue + ' days';
const url = /^https?:\/\//.test(String(r.loanUrl)) ? r.loanUrl : ($env.LENDLOOP_APP_URL || '#');
const html =
  '<div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;background:#f6f4ef;padding:32px">' +
  '<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #e7e2d8">' +
  '<div style="font-weight:700;font-size:18px;color:#1f3d2b;margin-bottom:24px">↻ LendLoop</div>' +
  '<h1 style="font-size:22px;margin:0 0 12px;color:#14211a">A friendly nudge</h1>' +
  '<p style="font-size:15px;line-height:1.6;color:#3b4a40">Hi ' + esc(r.borrower.firstName) + ',</p>' +
  '<p style="font-size:15px;line-height:1.6;color:#3b4a40">The <b>' + esc(r.tool.name) + '</b> you borrowed was due back on <b>' + esc(r.dueDate) + '</b> (' + esc(days) + ' ago). Please return it, or message the lender in the app if you need a little longer.</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#1f3d2b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;margin-top:12px">Open the loan</a>' +
  '</div></div>';
return {
  json: {
    idempotencyKey: r.idempotencyKey,
    channel: r.borrower.email ? 'email' : 'log',
    to: r.borrower.email,
    subject: line('Reminder: the ' + r.tool.name + ' is ' + days + ' overdue'),
    text: 'Hi ' + r.borrower.firstName + ',\n\nThe ' + r.tool.name + ' you borrowed was due back on ' + r.dueDate + ' (' + days + ' ago). Please return it soon.\n\n' + url + '\n\n— LendLoop',
    html,
  },
};
