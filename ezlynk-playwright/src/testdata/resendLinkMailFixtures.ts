import { ResendLinkMailPage } from '../pages/ResendLinkMailPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { RESEND_LINK_MAIL as data } from './resendLinkMail.js';

/**
 * Фикстура кейса AA-900004-001: Preconditions — зарегистрированный неподтверждённый Email кейса,
 * открытая "Please check your email" и одно исходное письмо; Cleanup — удаление писем кейса.
 */
export const test = defineTest.extend<{ resendLinkMailPage: ResendLinkMailPage }>({
  /**
   * Готовит страницу "Please check your email" и после теста удаляет письма кейса.
   * @param fixtures — Браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  resendLinkMailPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const resendPage = new ResendLinkMailPage(page, request);
    try {
      await resendPage.prepareResendCase();
      await use(resendPage);
    } finally {
      await resendPage.deleteCaseMails();
    }
  },
});
