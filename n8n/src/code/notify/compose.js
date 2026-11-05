// Turn one verified event into an email. Pure formatting, no I/O.
// Everything user-generated (names, tool names, the community name) is
// HTML-escaped, and header fields are collapsed to one line to rule out
// header injection. Emails are pointers: they say what happened and link back
// into the app; no messages, notes or addresses are ever copied in.
const e = $json.event;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmt = (iso) => {
  const d = new Date(iso + 'T00:00:00Z');
  return DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
};
const appUrl = String($env.LENDLOOP_APP_URL || '').replace(/\/$/, '');
const safeUrl = (u) => (/^https?:\/\//.test(String(u)) ? String(u) : appUrl || '#');

const community = (e.community && e.community.name) || 'LendLoop';
const actor = e.actor ? e.actor.firstName : 'A neighbour';
const tool = e.tool ? e.tool.name : 'a tool';
const when = e.loan ? fmt(e.loan.startDate) + ' – ' + fmt(e.loan.endDate) : '';
const b = (s) => '<b>' + esc(s) + '</b>';

const T = {
  'loan.requested': {
    subject: actor + ' would like to borrow your ' + tool,
    tag: 'Borrow request',
    body: b(actor) + ' asked to borrow your ' + b(tool) + ' for ' + b(when) + '.',
    text: actor + ' asked to borrow your ' + tool + ' for ' + when + '.',
    cta: 'Review the request',
  },
  'loan.approved': {
    subject: 'Approved: the ' + tool + ' is yours for ' + when,
    tag: 'Approved',
    body: b(actor) + ' approved your request to borrow the ' + b(tool) + ' for ' + b(when) + '. Pickup details are in the app.',
    text: actor + ' approved your request to borrow the ' + tool + ' for ' + when + '. Pickup details are in the app.',
    cta: 'See pickup details',
  },
  'loan.declined': {
    subject: 'Update on your request for the ' + tool,
    tag: 'Not this time',
    body: 'Your request to borrow the ' + b(tool) + ' for ' + b(when) + " wasn't approved this time. Someone else nearby may have one to lend.",
    text: 'Your request to borrow the ' + tool + ' for ' + when + " wasn't approved this time.",
    cta: 'Find another',
  },
  'loan.cancelled': {
    subject: 'Cancelled: ' + tool + ' (' + when + ')',
    tag: 'Cancelled',
    body: 'The loan of the ' + b(tool) + ' for ' + b(when) + ' has been cancelled.',
    text: 'The loan of the ' + tool + ' for ' + when + ' has been cancelled.',
    cta: 'View details',
  },
  'loan.returned': {
    subject: 'Thanks for returning the ' + tool,
    tag: 'Returned',
    body: b(actor) + ' confirmed the ' + b(tool) + ' is back. Thanks for being a great neighbour.',
    text: actor + ' confirmed the ' + tool + ' is back. Thanks for being a great neighbour.',
    cta: 'Borrow something else',
  },
  'loan.message': {
    subject: actor + ' sent you a message about the ' + tool,
    tag: 'New message',
    body: b(actor) + ' wrote to you about the ' + b(tool) + ' (' + esc(when) + '). Messages stay in the app — open the conversation to read and reply.',
    text: actor + ' wrote to you about the ' + tool + ' (' + when + '). Open the conversation to read and reply.',
    cta: 'Read and reply',
  },
  'member.requested': {
    subject: actor + ' asked to join ' + community,
    tag: 'Join request',
    body: b(actor) + ' asked to join ' + b(community) + '. Their note and area are waiting on the People page.',
    text: actor + ' asked to join ' + community + '. Review the request on the People page.',
    cta: 'Review requests',
  },
  'member.approved': {
    subject: "You're in: welcome to " + community,
    tag: 'Welcome',
    body: 'Your request to join ' + b(community) + ' was approved. See what neighbours are lending, or list something of your own.',
    text: 'Your request to join ' + community + ' was approved. See what neighbours are lending, or list something of your own.',
    cta: 'Open the board',
  },
}[e.type];

const url = safeUrl(e.url || (e.loan && e.loan.url));
const settings = appUrl ? appUrl + '/settings' : '';
// Correlation id (no PII): matches the loan timeline and the admin console.
const ref = String(e.traceId || '').replace(/[^a-f0-9]/gi, '').slice(0, 16);

// Shop-floor look, matching the app: ink header with a safety-yellow rule,
// a manila tag for the event, a yellow button with a hard edge.
const html =
  '<div style="background:#e9dfc8;padding:28px 12px;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">' +
  '<div style="max-width:520px;margin:0 auto;background:#fffaf0;border:3px solid #141414">' +
  '<div style="background:#141414;border-bottom:5px solid #ffd21f;padding:14px 22px;color:#ffd21f;font-weight:900;letter-spacing:.14em;font-size:13px;text-transform:uppercase">' + esc(community) + '</div>' +
  '<div style="padding:26px 22px 22px">' +
  '<div style="display:inline-block;background:#f2e3bf;border:2px solid #141414;padding:3px 10px;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#141414">' + esc(T.tag) + '</div>' +
  '<p style="font-size:15px;line-height:1.6;color:#2b2722;margin:18px 0 6px">Hi ' + esc(e.recipient.firstName) + ',</p>' +
  '<p style="font-size:16px;line-height:1.6;color:#141414;margin:0 0 24px">' + T.body + '</p>' +
  '<a href="' + esc(url) + '" style="display:inline-block;background:#ffd21f;color:#141414;text-decoration:none;padding:12px 20px;border:2px solid #141414;font-weight:800">' + esc(T.cta) + ' →</a>' +
  '</div>' +
  '<div style="border-top:2px dashed #c49a63;padding:14px 22px;font-size:12px;line-height:1.5;color:#6b6157">' +
  'You get this because you’re a member of ' + esc(community) + '. Details stay in the app; this email only tells you something changed.' +
  (settings ? ' <a href="' + esc(settings) + '" style="color:#6b6157">Choose which emails you get</a>.' : '') +
  (ref ? '<br>Ref ' + esc(ref) : '') +
  '</div></div></div>';

return {
  json: {
    eventId: e.eventId,
    type: e.type,
    channel: e.recipient.email ? 'email' : 'log',
    to: e.recipient.email,
    subject: line(T.subject),
    text:
      'Hi ' + e.recipient.firstName + ',\n\n' + T.text + '\n\n' + T.cta + ': ' + url + '\n\n— ' + community +
      (settings ? '\nChoose which emails you get: ' + settings : '') + (ref ? '\nRef ' + ref : ''),
    html,
  },
};
