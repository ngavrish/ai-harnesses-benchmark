import { ResendLinkMailPage } from '../../../src/pages/ResendLinkMailPage.js';
import { RESEND_LINK_MAIL } from '../../../src/testdata/resendLinkMail.js';
import { test } from '../../../src/testdata/resendLinkMailFixtures.js';

/**
 * AA-900004-001. Кнопка "Resend Link" отправляет повторное письмо "Confirm your EZ LYNK login".
 * Шаги: 1 — "Resend Link", 2 — письма кейса в ящике; проверяются пункты Expected results 2.1, 2.2
 * и 2.3. Preconditions (регистрация Email кейса, одно исходное письмо) и Cleanup (удаление писем
 * кейса из ящика) — в фикстуре.
 */
test(RESEND_LINK_MAIL.title, RESEND_LINK_MAIL.metadata, ResendLinkMailPage.checkResendLinkMail);
