console.log(JSON.stringify({ level: 'info', msg: 'mock due-soon reminder', idempotencyKey: $json.idempotencyKey, subject: $json.subject }));
return { json: { ...$json, channel: 'log' } };
