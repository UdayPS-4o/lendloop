// No email address on file → mock notification. The record of it is the
// signed receipt (channel "log") that Convex shows on the loan timeline; the
// log line is visible when the workflow is run manually in the n8n editor.
console.log(JSON.stringify({ level: 'info', msg: 'mock notification', eventId: $json.eventId, type: $json.type, subject: $json.subject }));
return { json: { ...$json, channel: 'log' } };
