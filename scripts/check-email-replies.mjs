import { ImapFlow } from 'imapflow';
const client = new ImapFlow({
  host: process.env.EMAIL_IMAP_HOST || 'imap.gmail.com',
  port: Number(process.env.EMAIL_IMAP_PORT || 993), secure: true,
  auth: { user: process.env.EMAIL_IMAP_USER || process.env.GMAIL_USER, pass: process.env.EMAIL_IMAP_PASSWORD || process.env.GMAIL_APP_PASSWORD },
  verifyOnly: true, logger: false, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000,
});
client.on('error', () => {});
try { await client.connect(); console.log('Incoming email authentication: ready'); }
catch (error) { console.log('Incoming email authentication: failed'); console.log('Error code:', error.code || 'CONNECTION_OR_AUTHENTICATION_ERROR'); process.exitCode = 1; }
finally { client.close(); }
