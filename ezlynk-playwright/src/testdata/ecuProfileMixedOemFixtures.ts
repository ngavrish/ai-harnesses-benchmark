import { EcuProfileMixedOemPage } from '../pages/EcuProfileMixedOemPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MIXED_OEM } from './ecuProfileMixedOem.js';

/**
 * Фикстура кейса AA-900445-001: вход техником A, ECM Custom-конфигурация, скачанные ECM/TCM-файлы
 * и визард на шаге "3. Upload binary files" до теста; закрытие меню 3dot, удаление профиля,
 * конфигурации и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ mixedOemPage: EcuProfileMixedOemPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление бывают дольше минуты.
   */
  mixedOemPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MIXED_OEM.testTimeoutMs);
    const mixedOemPage = new EcuProfileMixedOemPage(page);
    let prepareError: unknown;
    try {
      await mixedOemPage.prepareMixedOemCase();
      await use(mixedOemPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mixedOemPage.cleanUpMixedOemCase(),
      ]);
    }
  },
});
