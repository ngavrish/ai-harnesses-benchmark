import { EldPhoneNoAaEffectPage } from '../pages/EldPhoneNoAaEffectPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { ELD_PHONE_NO_AA_EFFECT as data } from './eldPhoneNoAaEffect.js';

/**
 * Фикстура кейса AA-900111-001: до теста (Preconditions) входит техником A в AA (страница теста)
 * и в ELD (отдельная сессия браузера), записывает и готовит настройки телефона; после теста
 * (Cleanup) возвращает настройки ELD и AA, удаляет приглашение и письма, закрывает сессию ELD.
 */
export const test = defineTest.extend<{
  eldPhoneNoAaEffectPage: EldPhoneNoAaEffectPage;
}>({
  /**
   * Готовит две сессии техника A и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей кейса.
   * @param info — Метаданные теста для увеличения таймаута на письмо.
   */
  eldPhoneNoAaEffectPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const eldContext = await browser.newContext();
    const caseFlow = new EldPhoneNoAaEffectPage(page, await eldContext.newPage());
    try {
      await caseFlow.prepareCase();
      await use(caseFlow);
    } finally {
      try {
        await caseFlow.cleanUp();
      } finally {
        await eldContext.close();
      }
    }
  },
});
