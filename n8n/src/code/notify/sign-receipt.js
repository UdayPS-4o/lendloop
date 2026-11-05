// Tell Convex the notification actually went out (not just "n8n accepted it").
// Paired-item lookup gets the composed message for whichever branch ran.
const msg = $('Compose notification').item.json;
const body = JSON.stringify({ eventId: msg.eventId, channel: msg.channel, executionId: String($execution.id) });
return { json: { body, signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:receipts', body) } };
