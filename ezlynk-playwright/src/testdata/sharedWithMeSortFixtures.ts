import type { BrowserContext } from '@playwright/test';
import {
  SharedWithMeSortSenderProfiles,
  SharedWithMeSortSenderTechnician,
} from '../pages/SharedWithMeSortSender.js';
import { SharedWithMeSortPage } from '../pages/SharedWithMeSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_WITH_ME_SORT as data } from './sharedWithMeSort.js';

/**
 * Выполняет этап Preconditions или Cleanup; ошибка получает название этапа (по хвосту отчёта гейта
 * иначе не понять, какой этап упал).
 * @param name Название этапа.
 * @param operation Асинхронная операция этапа.
 * @returns Функция, выполняющая этап.
 */
function runNamedStage(name: string, operation: () => Promise<unknown>): () => Promise<void> {
  return async () => {
    try {
      await operation();
    } catch (error) {
      throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  };
}

/** Отправитель кейса: логин и профили в одной отдельной сессии браузера. */
type CaseSender = {
  context: BrowserContext;
  technician: SharedWithMeSortSenderTechnician;
  profiles: SharedWithMeSortSenderProfiles;
};

/**
 * Фикстура кейса AA-900840-001: техник A скачивает файлы калибровки; два отправителя в отдельных сессиях
 * регистрируются, создают профили и шарят их технику A; техник A на вкладке "SHARED WITH ME".
 * Cleanup: исходная сортировка списка, шары и профили отправителей, письма подтверждения, скачанные файлы.
 */
export const test = defineTest.extend<{ sharedWithMeSortPage: SharedWithMeSortPage }>({
  /**
   * Готовит данные и стартовую вкладку, после теста выполняет Cleanup и пробрасывает ошибки.
   * @param fixtures — Страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Данные теста: таймаут и номер повтора.
   */
  sharedWithMeSortPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new SharedWithMeSortPage(page);
    const senders: CaseSender[] = [];
    let failure: unknown;
    try {
      let files = new Map<string, Buffer>();
      await runNamedStage('Preconditions техника A: файлы калибровки', async () => {
        await sortPage.files.logIn();
        files = await sortPage.fetchCalibrationFiles();
      })();
      for (const sender of data.senders) {
        const context = await browser.newContext();
        const senderPage = await context.newPage();
        const item: CaseSender = {
          context,
          technician: new SharedWithMeSortSenderTechnician(senderPage, sender),
          profiles: new SharedWithMeSortSenderProfiles(
            senderPage,
            testInfo.repeatEachIndex,
            sender,
          ),
        };
        senders.push(item);
        await runNamedStage(`Preconditions отправителя ${sender.key}: регистрация`, () =>
          item.technician.prepareRecipient(),
        )();
        await runNamedStage(`Preconditions отправителя ${sender.key}: профили и шары`, () =>
          item.profiles.prepareSenderShares(files),
        )();
      }
      await runNamedStage('Preconditions техника A: вкладка SHARED WITH ME', () =>
        sortPage.openSharedWithMeList(senders.map((item) => item.technician.email)),
      )();
      await use(sortPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        runNamedStage('Cleanup техника A: исходная сортировка', () => sortPage.restoreSort()),
        ...senders.flatMap((item) => [
          runNamedStage(`Cleanup отправителя ${item.technician.sender.key}: шары и профили`, () =>
            item.profiles.cleanUpSender(),
          ),
          runNamedStage(`Cleanup отправителя ${item.technician.sender.key}: письма`, () =>
            item.technician.cleanCase(),
          ),
          () => item.context.close(),
        ]),
        runNamedStage('Cleanup техника A: скачанные файлы', () =>
          sortPage.files.deleteDownloadedFiles(),
        ),
      ]);
    }
  },
});
