// Partial failure is still failure: mark the execution failed so the error
// workflow fires and it shows up red in n8n, not just as a counter.
const s = $('Summarize run').first().json;
if (s.failed > 0) throw new Error(s.failed + ' of ' + s.claimed + ' due-tomorrow heads-up(s) failed to send');
return [{ json: { ok: true, sent: s.sent } }];
