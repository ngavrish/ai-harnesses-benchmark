import { SwitchModeTipHiddenPage } from '../pages/SwitchModeTipHiddenPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { SWITCH_MODE_TIP_HIDDEN as data } from './switchModeTipHidden.w6.js';

/**
 * Фикстура кейса AA-900082-001: до теста (Preconditions) готовит нового подтверждённого техника
 * с IsSwitchModeTipHidden = 0, выбирает портал техника и выходит из аккаунта, не закрывая подсказку;
 * после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения.
 */
export const test = defineTest.extend<{
  switchModeTipHiddenPage: SwitchModeTipHiddenPage;
}>({
  /**
   * Готовит страницу входа техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  switchModeTipHiddenPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const tipPage = new SwitchModeTipHiddenPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await tipPage.prepareCase();
      await use(tipPage);
    } finally {
      await tipPage.cleanUpCase();
    }
  },
});
