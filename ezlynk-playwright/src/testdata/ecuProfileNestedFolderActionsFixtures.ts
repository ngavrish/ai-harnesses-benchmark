import { EcuProfileNestedFolderActionsPage } from '../pages/EcuProfileNestedFolderActionsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_NESTED_FOLDER_ACTIONS } from './ecuProfileNestedFolderActions.js';

/**
 * Фикстура кейса AA-900316-001: вход техником A, запись исходного состояния общих профилей, папки кейса
 * с подпапками, копиями и расшаренным "AAT-REAL B rated" на PUBLIC и DRAFT до теста; после теста —
 * закрытие окон, сброс фильтра и сортировки, возврат "AAT-REAL B rated" в исходную папку, удаление
 * копий и папок кейса этого прогона.
 */
export const test = defineTest.extend<{ nestedFolderPage: EcuProfileNestedFolderActionsPage }>({
  /**
   * Готовит данные и страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: длинная подготовка и ~20 загрузок списка.
   */
  nestedFolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_NESTED_FOLDER_ACTIONS.testTimeoutMs);
    const nestedFolderPage = new EcuProfileNestedFolderActionsPage(page);
    let prepareError: unknown;
    try {
      await nestedFolderPage.prepareNestedFolderCase();
      await use(nestedFolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      // Каждая операция отдельно: сбой одной не оставляет остальные данные кейса на стенде.
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => nestedFolderPage.closeCaseOverlays(),
        () => nestedFolderPage.resetCaseTableState(),
        () => nestedFolderPage.restoreSharedProfileFolder(),
        () => nestedFolderPage.deleteCaseCopies(),
        () => nestedFolderPage.deleteCaseFolder('public', 'publicFolder'),
        () => nestedFolderPage.deleteCaseFolder('draft', 'draftFolder'),
      ]);
    }
  },
});
