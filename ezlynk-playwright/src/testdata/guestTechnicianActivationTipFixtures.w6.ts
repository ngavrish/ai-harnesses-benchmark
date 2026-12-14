import { GuestTechnicianActivationTipPage } from '../pages/GuestTechnicianActivationTipPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6.js';
import { GUEST_TECHNICIAN_ACTIVATION_TIP as data } from './guestTechnicianActivationTip.js';
import type { ActivationTipCloseMode } from './guestTechnicianActivationTip.js';

/**
 * Готовит страницу кейса для способа закрытия тултипа, выполняет тест и Cleanup.
 * @param page — Браузерная страница теста.
 * @param mode — Способ закрытия тултипа.
 * @param use — Выполняет тест с подготовленной страницей.
 */
async function runActivationTipCase(
  page: import('@playwright/test').Page,
  mode: ActivationTipCloseMode,
  use: (tipPage: GuestTechnicianActivationTipPage) => Promise<void>,
): Promise<void> {
  const tipPage = new GuestTechnicianActivationTipPage(page, data.readEnv('WEB_BASE_URL'), mode);
  try {
    await tipPage.prepareCase();
    await use(tipPage);
  } finally {
    await tipPage.cleanUpCase();
  }
}

/**
 * Фикстуры кейса AA-900088-001 (запуски "крестик" и "Enter information"): до теста (Preconditions) в другом
 * профиле браузера готовят подтверждённый логин с гостевым аккаунтом техника и выходят; тестовая страница
 * открывает "LOG IN TO EZ LYNK"; после теста (Cleanup) закрывают регистрационную форму без отправки,
 * выходят из аккаунта и удаляют письма подтверждения.
 */
export const test = defineTest.extend<{
  activationTipCrossPage: GuestTechnicianActivationTipPage;
  activationTipEnterPage: GuestTechnicianActivationTipPage;
}>({
  /**
   * Готовит запуск со способом "крестик".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  activationTipCrossPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    await runActivationTipCase(page, data.runs.cross.mode, use);
  },
  /**
   * Готовит запуск со способом "Enter information".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  activationTipEnterPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    await runActivationTipCase(page, data.runs.enterInformation.mode, use);
  },
});
