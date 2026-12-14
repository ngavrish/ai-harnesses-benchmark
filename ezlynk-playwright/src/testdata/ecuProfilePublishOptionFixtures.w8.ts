import { EcuProfilePublishOptionPage } from '../pages/EcuProfilePublishOptionPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_OPTION } from './ecuProfilePublishOption.w8.js';

/**
 * Фикстура кейса AA-900299-001: вход техником A и папка Cal ID F_SUPERDUTY_1112_67LCA вкладки
 * PUBLIC с public-профилем кейса; после теста закрывает дропдаун меню 3dot, данные стенда не меняются.
 */
export const test = defineTest.extend<{ publishOptionPage: EcuProfilePublishOptionPage }>({
  /**
   * Готовит папку Cal ID, после теста закрывает дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и списки папки бывают дольше минуты.
   */
  publishOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_PUBLISH_OPTION.testTimeoutMs);
    const publishOptionPage = new EcuProfilePublishOptionPage(page);
    let prepareError: unknown;
    try {
      await publishOptionPage.preparePublishCase();
      await use(publishOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishOptionPage.closeMenus(),
      ]);
    }
  },
});
