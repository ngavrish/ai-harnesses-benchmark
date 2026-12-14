import { EcuProfileOpenInEditorOptionPage } from '../pages/EcuProfileOpenInEditorOptionPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OPEN_IN_EDITOR_OPTION } from './ecuProfileOpenInEditorOption.w7.js';

/**
 * Фикстура кейса AA-900307-001: вход техником A, скачанный ECM-файл и созданный OEM-профиль
 * "AA-900307 OEM" в папке Cal ID PUBLIC до теста; после теста закрывает дропдаун меню 3dot,
 * удаляет OEM-профиль и скачанный файл.
 */
export const test = defineTest.extend<{
  openInEditorOptionPage: EcuProfileOpenInEditorOptionPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке, затем передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и создание профиля бывают дольше минуты.
   */
  openInEditorOptionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OPEN_IN_EDITOR_OPTION.testTimeoutMs);
    const openInEditorOptionPage = new EcuProfileOpenInEditorOptionPage(page);
    let prepareError: unknown;
    try {
      await openInEditorOptionPage.prepareOpenInEditorCase();
      await use(openInEditorOptionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => openInEditorOptionPage.cleanUpOpenInEditorCase(),
      ]);
    }
  },
});
