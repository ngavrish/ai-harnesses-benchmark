import { expect, test, type Locator, type Response } from '@playwright/test';
import { SHARED_WITH_ME_SORT as data } from '../testdata/sharedWithMeSort.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Общие действия сессий кейса AA-900840-001 в разделе ECU Profiles: корневая папка Cal ID с догрузкой
 * порций прокруткой до своей строки, идентификатор профиля из строки и удаление своего профиля по id.
 */
export class SharedWithMeSortBase extends EcuProfileBinaryDownloadPage {
  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит строки списка папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowByName(name: string): Locator {
    return this.listRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит кнопку 3dot на вкладке "INFO" ECU-профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Ожидает HTTP-ответ на действие в UI с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Закрывает подсказку нового техника "You can switch between applications here." кнопкой "Got it!":
   * она перекрывает кнопки в правой верхней части страницы.
   */
  async closeSwitchAppsHint(): Promise<void> {
    const gotIt = this.page.getByText('Got it!', { exact: true });
    if (!(await gotIt.isVisible())) return;
    await this.click(gotIt);
    await this.waitFor(gotIt, 'hidden');
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока строка не появится в DOM: чужие записи в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollListToRow(row: Locator): Promise<boolean> {
    for (let portion = 0; portion < data.list.maxPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await this.listRows.count();
      if (shown === 0) return false;
      let grown = false;
      for (let attempt = 1; attempt <= data.list.scrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.listRows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, data.list.wheelPx);
        });
        grown = await expect(this.listRows)
          .not.toHaveCount(shown, { timeout: data.list.portionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return (await row.count()) > 0;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию (засеянные
   * "AAT-REAL …" и профили кейса "AA-900840 …" стоят сразу за папками) и догружает порции до строки.
   * @param calId Cal ID папки.
   * @param row Строка профиля.
   * @returns true, если строка показана.
   */
  async openCalIdRootAtRow(calId: string, row: Locator): Promise<boolean> {
    const listPath = data.api.buildListPath(calId);
    const listed = this.startSlowResponseWait(
      listPath,
      (response) => new URL(response.url()).pathname.toLowerCase() === listPath.toLowerCase(),
      data.pageLoadTimeoutMs,
    );
    await this.openRoute(data.routes.buildCalIdRootByNameDesc(calId));
    const response = await listed();
    if (!response.ok()) throw new Error(`Папка ${calId} не загрузилась: HTTP ${response.status()}`);
    await test.step(`Дождаться строк папки Cal ID [CalId=${calId}]`, async () => {
      await this.listRows
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs })
        .catch(() => undefined);
      await this.globalSpinner.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
    await this.closeSwitchAppsHint();
    return this.scrollListToRow(row);
  }

  /**
   * Находит идентификатор профиля корневой папки Cal ID по имени строки на экране (атрибут test-id строки).
   * @param calId Cal ID папки.
   * @param name Имя профиля.
   * @returns Идентификатор профиля или undefined, если строки нет.
   */
  async readProfileIdByName(calId: string, name: string): Promise<number | undefined> {
    const row = this.getProfileRowByName(name);
    for (let attempt = 1; attempt <= data.list.folderOpenAttempts; attempt += 1) {
      if (await this.openCalIdRootAtRow(calId, row)) {
        const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
        const match = /^ecu_profile_id_(\d+)$/.exec(testId);
        if (!match?.[1]) throw new Error(`Неожиданный test-id строки "${name}": ${testId}`);
        return Number(match[1]);
      }
    }
    return undefined;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Если профиля нет,
   * ничего не делает.
   * @param calId Cal ID профиля.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(calId: string, id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo(calId, id));
    const isFound = await test.step(`Дождаться вкладки INFO своего профиля [профиль=${id}]`, () =>
      Promise.race([
        this.profileMenuButton.waitFor({ timeout: data.pageLoadTimeoutMs }).then(() => true),
        this.page
          .waitForURL(/\/wp\/notFound/, { timeout: data.pageLoadTimeoutMs })
          .then(() => false),
      ]).catch(() => false));
    if (!isFound) return;
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.closeSwitchAppsHint();
    await this.click(this.profileMenuButton);
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: formatExactText('Delete') }),
    );
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.fileTransferTimeoutMs,
    );
    await this.click(
      this.page
        .locator('app-delete-ecu-item-modal app-button')
        .filter({ hasText: formatExactText('Delete') }),
    );
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление своего профиля ${id} принято стендом`);
  }
}
