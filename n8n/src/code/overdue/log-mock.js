console.log(JSON.stringify({ level: 'info', msg: 'mock overdue reminder', idempotencyKey: $json.idempotencyKey, subject: $json.subject }));
return { json: { ...$json, channel: 'log' } };
