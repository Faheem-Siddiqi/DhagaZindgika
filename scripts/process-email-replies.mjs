const secret = process.env.CRON_SECRET || '';
if (secret.length < 32) throw Error('Set a private CRON_SECRET of at least 32 characters.');
const url = process.env.EMAIL_REPLY_PROCESS_URL || new URL('/api/email-replies/process', process.env.APP_BASE_URL || 'http://localhost:3000').toString();
const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, redirect: 'error' });
const result = await response.json();
if (!response.ok) { console.error('Email reply processing failed. Check the mailbox settings and connection.'); process.exitCode = 1; }
else if (!result.enabled) { console.log('Email replies are off. Verify the mailbox, then set EMAIL_REPLIES_ENABLED=true.'); }
else { console.log(`Email replies processed: ${result.processed || 0}${result.busy ? ' (another check is running)' : ''}`); }
