import type { BrowserContext } from '@playwright/test';
import { DemoRepeatCreationPage } from '../pages/DemoRepeatCreationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_REPEAT_CREATION as data } from './demoRepeatCreation.js';

/** Подготовленные сессии кейса AA-900459-001. */
type DemoRepeatSessions = {
  /** Первая сессия техника A: пустая вкладка браузера. */
  firstA: DemoRepeatCreationPage;
  /** Вторая сессия техника A: корневая папка тестового Cal ID. */
  secondA: DemoRepeatCreationPage;
  /** Сессия техника B: корневая папка тестового Cal ID. */
  techB: DemoRepeatCreationPage;
  /** Сохранённый адрес ECU Editor demo-профиля из baseline-профиля A и конфигурации A. */
  savedUrl: string;
  /** ID demo-профиля, созданного в Preconditions. */
  firstDemoId: number;
};

/**
 * Фикстура кейса AA-900459-001: первая сессия техника A создаёт demo-профиль из baseline-профиля A и
 * конфигурации A, сохраняет адрес ECU Editor и уходит на пустую вкладку; вторая сессия техника A и
 * сессия техника B открывают корневую папку Cal ID. После теста (Cleanup) ECU Editor закрывается во
 * всех сессиях даже при ошибке; demo-профили стенд удаляет сам через 48 часов.
 */
export const test = defineTest.extend<{ demoRepeatSessions: DemoRepeatSessions }>({
  /**
   * Готовит три сессии кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста (первая сессия техника A) и браузер для остальных сессий.
   * @param use — Выполняет тест с подготовленными сессиями.
   * @param testInfo — Сведения о тесте: три входа и три demo-профиля дольше стандартного тайм-аута.
   */
  demoRepeatSessions: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const firstA = new DemoRepeatCreationPage(page, 'TECH_A');
    const contexts: BrowserContext[] = [];
    const sessions = [firstA];
    let prepareError: unknown;
    try {
      const secondContext = await browser.newContext();
      contexts.push(secondContext);
      const techBContext = await browser.newContext();
      contexts.push(techBContext);
      const secondA = new DemoRepeatCreationPage(await secondContext.newPage(), 'TECH_A');
      const techB = new DemoRepeatCreationPage(await techBContext.newPage(), 'TECH_B');
      sessions.push(secondA, techB);
      await firstA.prepareSession();
      const { url: savedUrl, id: firstDemoId } = await firstA.createFirstDemo();
      await firstA.openBlankPage();
      await secondA.prepareSession();
      await techB.prepareSession();
      await use({ firstA, secondA, techB, savedUrl, firstDemoId });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => DemoRepeatCreationPage.closeAllEditors(sessions),
        ...contexts.map((context) => () => context.close()),
      ]);
    }
  },
});
