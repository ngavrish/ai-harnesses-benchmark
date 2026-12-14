import { BaselineProfileReplacePage } from '../pages/BaselineProfileReplacePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901181-001: вход администратором, файл техника A, создание и открытие профиля
 * "AA-901181 <метка прогона>" до теста; удаление профиля прогона (Cleanup) после теста, даже при ошибке.
 * Файл замены живёт только в памяти теста, локального файла для удаления нет.
 */
export const test = defineTest.extend<{
  baselineProfileReplacePage: BaselineProfileReplacePage;
}>({
  /**
   * Готовит страницу Baseline-профиля и после теста удаляет профили прогона.
   * @param fixtures — Браузерная страница теста и браузер для контекста техника.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileReplacePage: async ({ page, browser }, use, info) => {
    // Вход двух ролей, скачивание файлов и мастер на медленном стенде занимают больше 90 с.
    info.setTimeout(creation.testTimeoutMs);
    const profilePage = new BaselineProfileReplacePage(page, browser);
    let prepareError: unknown;
    try {
      await profilePage.prepareCase();
      await use(profilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profilePage.deleteCaseProfiles(),
      ]);
    }
  },
});
