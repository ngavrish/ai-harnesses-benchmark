import { getFailedLocator } from './ui/failureEvidence.js';
import { loadUiConfig } from './config/ui.js';
import { test as defineTest } from './fixtures.js';
import type { JSHandle, TestInfo } from '@playwright/test';
import { getExpectedResultForTest } from './reporting/traceability.js';

/**
 * Текст окна стенда об оборванном шлюзом долгом запросе: операция при этом обычно завершается на сервере,
 * а окно перекрывает страницу до нажатия OK.
 */
const SERVER_TIMEOUT_MESSAGE = /not able to produce a timely response/i;
/** Сколько окон ошибок стенда закрывать за один вызов обработчика. */
const ERROR_MODAL_LIMIT = 5;

/**
 * Прикладывает снимок экрана по настройкам запуска; при недоступности устройства или страницы сохраняет пояснение.
 * @param info — Результат и вложения текущего теста.
 * @param name — Название вложения в отчёте.
 * @param capture — Асинхронное получение PNG-снимка.
 */
async function attachScreen(info: TestInfo, name: string, capture: () => Promise<Buffer>) {
  if (info.status === 'passed' && !loadUiConfig().screenshotOnSuccess) return;
  try {
    await info.attach(name, { body: await capture(), contentType: 'image/png' });
  } catch {
    await info.attach(`${name} unavailable`, {
      body: 'Screenshot capture failed because the page or device was unavailable at teardown.',
      contentType: 'text/plain',
    });
  }
}

/** Фикстуры UI-сценариев с финальным ожидаемым результатом и диагностикой экрана. */
export const test = defineTest.extend<{ expectedResult: string }>({
  /**
   * Передаёт финальному шагу исходный текст ожидаемого результата.
   * @param fixtures — Неиспользуемые зависимости фикстуры.
   * @param use — Выполняет тест с полем expected из источника сценария.
   * @param info — Метаданные текущего теста для поиска исходной записи.
   */
  expectedResult: async ({}, use, info) => {
    await use(getExpectedResultForTest(info));
  },
  /**
   * После теста сохраняет снимок страницы; при падении добавляет DOM без значений паролей и обводит доступный проблемный элемент.
   * @param fixtures — Страница текущего теста.
   * @param use — Выполняет тест до сбора диагностики.
   * @param info — Статус теста и API добавления вложений.
   */
  page: async ({ page }, use, info) => {
    // Окно об оборванном запросе закрывается перед любым действием: проверки затем читают итог в UI.
    // Окна ошибок стенда (оборванный запрос) перекрывают страницу; их может быть несколько сразу.
    // У хоста окна нет собственного бокса: видимость проверяется по содержимому окна.
    const errorModals = page
      .locator('app-info-modal .app-modal__content')
      .filter({ hasText: SERVER_TIMEOUT_MESSAGE })
      .or(page.locator('app-server-error-modal .app-modal__content'));
    await page.addLocatorHandler(
      errorModals.first(),
      async () => {
        for (
          let index = 0;
          index < ERROR_MODAL_LIMIT && (await errorModals.count()) > 0;
          index += 1
        )
          await errorModals
            .first()
            .locator('app-button')
            .filter({ hasText: /^\s*OK\s*$/ })
            .first()
            .click();
      },
      { noWaitAfter: true },
    );
    try {
      await use(page);
    } finally {
      const failed = info.status === 'failed' || info.status === 'timedOut';
      let overlay: JSHandle<HTMLElement> | undefined;
      if (failed) {
        try {
          const html = await page.evaluate(() => {
            const root = document.documentElement.cloneNode(true) as HTMLElement;
            root
              .querySelectorAll('input[type="password"]')
              .forEach((input) => input.removeAttribute('value'));
            return '<!DOCTYPE html>\n' + root.outerHTML;
          });
          await info.attach('Web DOM on failure', { body: html, contentType: 'text/html' });
        } catch {
          await info.attach('Web DOM unavailable', {
            body: 'DOM страницы недоступен при завершении теста.',
            contentType: 'text/plain',
          });
        }
        try {
          const locator = getFailedLocator(info);
          if (locator && locator.page() === page)
            await locator.scrollIntoViewIfNeeded({ timeout: 1000 });
          const box =
            locator && locator.page() === page
              ? await locator.boundingBox({ timeout: 1000 })
              : null;
          if (box) {
            overlay = await page.evaluateHandle((box) => {
              const marker = document.createElement('div');
              marker.setAttribute('data-test-failure-highlight', '');
              Object.assign(marker.style, {
                position: 'fixed',
                left: `${box.x}px`,
                top: `${box.y}px`,
                width: `${box.width}px`,
                height: `${box.height}px`,
                border: '3px solid red',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                zIndex: '2147483647',
              });
              document.documentElement.appendChild(marker);
              return marker;
            }, box);
          } else {
            await info.attach('Web failure highlight unavailable', {
              body: 'Проблемный элемент отсутствует, скрыт или не определён проверкой.',
              contentType: 'text/plain',
            });
          }
        } catch {
          await info.attach('Web failure highlight unavailable', {
            body: 'Проблемный элемент отсутствует, скрыт или не определён проверкой.',
            contentType: 'text/plain',
          });
        }
      }
      await attachScreen(info, 'Web screen after test', () =>
        page.screenshot({
          timeout: loadUiConfig().screenshotTimeoutMs,
          mask: [page.locator('input[type="password"]')],
        }),
      );
      if (overlay) {
        await overlay
          .evaluate((node) => node.remove())
          .catch(() => {
            /* Page may have closed during teardown. */
          });
        await overlay.dispose().catch(() => {
          /* Page may have closed during teardown. */
        });
      }
    }
  },
  /**
   * Сохраняет снимок Android до завершения приложения нижележащей фикстурой.
   * @param fixtures — Подготовленный экран входа Android.
   * @param use — Выполняет тест с экраном входа.
   * @param info — Метаданные теста для снимка.
   */
  androidLogin: async ({ androidLogin }, use, info) => {
    try {
      await use(androidLogin);
    } finally {
      // Capture before the underlying login fixture terminates the app.
      await attachScreen(info, 'Android screen after test', async () =>
        androidLogin.takeScreenshot(),
      );
    }
  },
  /**
   * Сохраняет снимок мобильной сессии, если фикстура Android ещё не добавила его в отчёт.
   * @param fixtures — Активная мобильная сессия.
   * @param use — Выполняет тест в этой сессии.
   * @param info — Статус и уже добавленные вложения теста.
   */
  mobileSession: async ({ mobileSession }, use, info) => {
    try {
      await use(mobileSession);
    } finally {
      // Also cover mobile tests that do not request the Android login fixture.
      if (!info.attachments.some((a) => a.name.startsWith('Android screen after test'))) {
        await attachScreen(info, 'Mobile screen after test', async () =>
          Buffer.from(await mobileSession.driver.takeScreenshot(), 'base64'),
        );
      }
    }
  },
});
export { expect } from './ui/failureEvidence.js';
