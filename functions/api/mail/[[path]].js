import { handleMail } from '../../_lib/mail.js';

// /api/mail/config, subscribe, confirm, unsubscribe: see functions/_lib/mail.js
export const onRequest = context => handleMail(context);
