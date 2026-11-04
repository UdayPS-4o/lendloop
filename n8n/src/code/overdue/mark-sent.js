const r = $('Compose reminder').item.json;
return { json: { idempotencyKey: r.idempotencyKey, status: 'sent', channel: r.channel } };
