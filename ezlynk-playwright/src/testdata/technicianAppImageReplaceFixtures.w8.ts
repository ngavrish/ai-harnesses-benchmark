import { TechnicianAppImageReplacePage } from '../pages/TechnicianAppImageReplacePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900780-001: вход техником A и изображение A до теста; после теста (Cleanup) —
 * выход со страницы редактирования без "Save", проверка, что изображение A осталось, и возврат
 * исходного изображения общей учётки.
 */
export const test = defineTest.extend<{ imageReplacePage: TechnicianAppImageReplacePage }>({
  /**
   * Готовит страницу Technician App Information и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  imageReplacePage: async ({ page }, use) => {
    const imageReplacePage = new TechnicianAppImageReplacePage(page);
    let prepareError: unknown;
    try {
      await imageReplacePage.prepareCase();
      await use(imageReplacePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => imageReplacePage.goBackWithoutSave(),
        () => imageReplacePage.verifyImageARemains(),
        () => imageReplacePage.restoreOriginalLogo(),
      ]);
    }
  },
});
