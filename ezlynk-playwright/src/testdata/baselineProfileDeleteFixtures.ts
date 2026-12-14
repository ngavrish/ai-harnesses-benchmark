import { BaselineProfileDeletePage } from '../pages/BaselineProfileDeletePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901182-001: вход администратором, файл техника A, создание и открытие профиля
 * "AA-901182 <метка прогона>" до теста. Профиль удаляет сам сценарий; после теста — страховочное
 * удаление профилей прогона, если тест упал до удаления.
 */
export const test = defineTest.extend<{
  baselineProfileDeletePage: BaselineProfileDeletePage;
}>({
  /**
   * Готовит страницу Baseline-профиля и после теста удаляет оставшиеся профили прогона.
   * @param fixtures — Браузерная страница теста и браузер для контекста техника.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileDeletePage: async ({ page, browser }, use, info) => {
    // Вход двух ролей, скачивание файлов и мастер на медленном стенде занимают больше 90 с.
    info.setTimeout(creation.testTimeoutMs);
    const profilePage = new BaselineProfileDeletePage(page, browser);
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
