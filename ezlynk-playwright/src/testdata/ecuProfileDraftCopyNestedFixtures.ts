import { EcuProfileDraftCopyNestedPage } from '../pages/EcuProfileDraftCopyNestedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_COPY_NESTED as data } from './ecuProfileDraftCopyNested.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900483-001: Preconditions до теста (вход техником A, своя родительская Draft-папка
 * с вложенной подпапкой, исходный draft-профиль — копия "AAT-REAL pub 5", перенесённая во вложенную
 * подпапку, открытая таблица этой подпапки) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ draftCopyNestedPage: EcuProfileDraftCopyNestedPage }>({
  /**
   * Готовит папки и исходный draft-профиль; после теста удаляет копию, исходный профиль и папки кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профилей и папок.
   */
  draftCopyNestedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const draftCopyNestedPage = new EcuProfileDraftCopyNestedPage(page);
    let prepareError: unknown;
    try {
      await draftCopyNestedPage.prepareDraftCopyNestedCase();
      await use(draftCopyNestedPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftCopyNestedPage.cleanUpDraftCopyNestedCase(),
      ]);
    }
  },
});
