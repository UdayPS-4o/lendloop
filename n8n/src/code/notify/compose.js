// Turn one verified loan event into an email. Pure formatting, no I/O.
// Everything user-generated (names, tool names) is HTML-escaped, and header
// fields are collapsed to one line to rule out header injection.
const e = $json.event;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmt = (iso) => {
  const d = new Date(iso + 'T00:00:00Z');
  return DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
};
const safeUrl = (u) => (/^https?:\/\//.test(String(u)) ? String(u) : ($env.LENDLOOP_APP_URL || '#'));

const actor = e.actor ? e.actor.firstName : 'A neighbour';
const tool = e.tool.name;
const when = fmt(e.loan.startDate) + ' – ' + fmt(e.loan.endDate);

const T = {
  'loan.requested': {
    subject: actor + ' would like to borrow your ' + tool,
    heading: 'New borrow request',
    body: '<b>' + esc(actor) + '</b> asked to borrow your <b>' + esc(tool) + '</b> for <b>' + esc(when) + '</b>.',
    text: actor + ' asked to borrow your ' + tool + ' for ' + when + '.',
    cta: 'Review the request',
  },
  'loan.approved': {
    subject: 'Approved: the ' + tool + ' is yours for ' + when,
    heading: "You're all set",
    body: '<b>' + esc(actor) + '</b> approved your request to borrow the <b>' + esc(tool) + '</b> for <b>' + esc(when) + '</b>.',
    text: actor + ' approved your request to borrow the ' + tool + ' for ' + when + '.',
    cta: 'See pickup details',
  },
  'loan.declined': {
    subject: 'Update on your request for the ' + tool,
    heading: 'Request not approved',
    body: 'Your request to borrow the <b>' + esc(tool) + '</b> for <b>' + esc(when) + "</b> wasn't approved this time. Someone else nearby may have one to lend.",
    text: 'Your request to borrow the ' + tool + ' for ' + when + " wasn't approved this time.",
    cta: 'Open LendLoop',
  },
  'loan.cancelled': {
    subject: 'Cancelled: ' + tool + ' (' + when + ')',
    heading: 'Loan cancelled',
    body: 'The loan of the <b>' + esc(tool) + '</b> for <b>' + esc(when) + '</b> has been cancelled.',
    text: 'The loan of the ' + tool + ' for ' + when + ' has been cancelled.',
    cta: 'View details',
  },
  'loan.returned': {
    subject: 'Thanks for returning the ' + tool,
    heading: 'Returned — thank you!',
    body: '<b>' + esc(actor) + '</b> confirmed the <b>' + esc(tool) + '</b> is back. Thanks for being a great neighbour.',
    text: actor + ' confirmed the ' + tool + ' is back. Thanks for being a great neighbour.',
    cta: 'Borrow something else',
  },
}[e.type];

const url = safeUrl(e.loan.url);
// Correlation id (no PII): matches the loan timeline and the admin console.
const ref = String(e.traceId || '').replace(/[^a-f0-9]/gi, '').slice(0, 16);
const html =
  '<div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;background:#eceee9;padding:32px">' +
  '<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #d2d7cf">' +
  '<div style="font-weight:700;font-size:18px;color:#24503a;margin-bottom:24px">↻ LendLoop</div>' +
  '<h1 style="font-size:22px;margin:0 0 12px;color:#17211b">' + esc(T.heading) + '</h1>' +
  '<p style="font-size:15px;line-height:1.6;color:#46524a;margin:0 0 8px">Hi ' + esc(e.recipient.firstName) + ',</p>' +
  '<p style="font-size:15px;line-height:1.6;color:#46524a;margin:0 0 24px">' + T.body + '</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#24503a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">' + esc(T.cta) + '</a>' +
  '<p style="font-size:12px;color:#7a857d;margin:28px 0 0">You are receiving this because you use LendLoop. Details stay in the app — this email only tells you something changed.<br>Ref ' + esc(ref) + '</p>' +
  '</div></div>';

return {
  json: {
    eventId: e.eventId,
    type: e.type,
    channel: e.recipient.email ? 'email' : 'log',
    to: e.recipient.email,
    subject: line(T.subject),
    text: 'Hi ' + e.recipient.firstName + ',\n\n' + T.text + '\n\n' + T.cta + ': ' + url + '\n\n— LendLoop' + (ref ? '\nRef ' + ref : ''),
    html,
  },
};
