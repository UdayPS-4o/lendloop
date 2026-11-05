// Error workflow: turn n8n's error payload into a small, redacted report.
// Error messages can echo payloads, so emails are scrubbed and length capped.
const { execution = {}, workflow = {}, trigger } = $json;
const scrub = (s) => String(s || '').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]').slice(0, 500);
const error = execution.error || (trigger && trigger.error) || {};
const report = {
  executionId: String(execution.id || ('trigger-' + Date.now())),
  workflow: String(workflow.name || 'unknown').slice(0, 200),
  message: scrub(error.message || error.description || 'Unknown error'),
};
const node = execution.lastNodeExecuted || (error.node && error.node.name);
if (node) report.node = String(node).slice(0, 200);
if (execution.mode) report.mode = String(execution.mode);
const body = JSON.stringify(report);
return [{
  json: {
    report,
    body,
    signature: sign($env.LENDLOOP_CALLBACK_SIGNING_KEYS, 'convex:failures', body),
    alertText: '⚠️ LendLoop automation failed: ' + report.workflow + (report.node ? ' at "' + report.node + '"' : '') + ' — ' + report.message,
  },
}];
