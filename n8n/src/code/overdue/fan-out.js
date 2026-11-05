// One item per leased reminder. dedupeKey includes the attempt number: the
// next node drops anything this n8n instance already processed (e.g. an
// operator re-running an old execution), while a fresh lease for a reminder
// that previously *failed* gets a new attempt number and goes through.
const res = $input.first().json;
const items = Array.isArray(res.items) ? res.items : [];
const community = (res.community && res.community.name) || 'LendLoop';
return items.map((r) => ({ json: { ...r, community, dedupeKey: r.idempotencyKey + '#' + r.attempt } }));
