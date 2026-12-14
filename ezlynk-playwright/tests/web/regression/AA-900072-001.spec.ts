import { ResetPasswordLinkPage } from '../../../src/pages/ResetPasswordLinkPage.js';
import { RESET_PASSWORD_LINK } from '../../../src/testdata/resetPasswordLink.js';
import { test } from '../../../src/testdata/resetPasswordLinkFixtures.js';

/**
 * AA-900072-001. Ссылка "here" из письма "Reset Password" открывает страницу
 * с заголовком "Reset password for <Email>".
 * Expected results: 1.1, 2.1 — отдельные проверки в ResetPasswordLinkPage.
 * Preconditions и Cleanup (закрытие вкладок, удаление писем) — в фикстуре resetPasswordLinkFixtures.
 */
test(
  RESET_PASSWORD_LINK.title,
  RESET_PASSWORD_LINK.metadata,
  ResetPasswordLinkPage.checkResetPasswordLink,
);
