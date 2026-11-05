// Renders n8n credentials from environment variables to stdout, for
// `n8n import:credentials`. n8n encrypts them with N8N_ENCRYPTION_KEY on
// import. Nothing secret is ever written into the repository or the
// exported workflow JSON — workflows reference these credentials by id only.
const env = process.env;

function required(name) {
  const value = env[name];
  if (!value) {
    console.error(`[lendloop-bootstrap] missing required env var ${name}`);
    process.exit(1);
  }
  return value;
}

const smtpAuth = Boolean(env.SMTP_USER);
const credentials = [
  {
    id: 'LendLoopSmtpCred',
    name: 'LendLoop SMTP',
    type: 'smtp',
    data: {
      user: env.SMTP_USER || '',
      password: env.SMTP_PASSWORD || '',
      host: env.SMTP_HOST || 'mailpit',
      port: Number(env.SMTP_PORT || 1025),
      secure: env.SMTP_SECURE === 'true',
      // Local Mailpit speaks plain SMTP; real providers should use TLS.
      disableStartTls: !smtpAuth && env.SMTP_SECURE !== 'true',
    },
  },
  {
    id: 'LendLoopHookAuth',
    name: 'LendLoop webhook token',
    type: 'httpHeaderAuth',
    data: { name: 'Authorization', value: `Bearer ${required('LENDLOOP_WEBHOOK_TOKEN')}` },
  },
];

process.stdout.write(JSON.stringify(credentials));
