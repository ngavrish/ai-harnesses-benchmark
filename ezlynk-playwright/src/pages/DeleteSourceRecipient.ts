import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DELETE_SOURCE as data } from '../testdata/ecuProfileDeleteSource.js';
import { SWITCH_CUSTOM_CONFIG as recipientData } from '../testdata/switchCustomConfig.js';
import { isRunName } from '../testdata/runData.js';
import { ReplaceSharedRecipient } from './ReplaceSharedRecipient.js';

type FolderKind = 'public' | 'draft';

type ListedProfile = { id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900543-001 в отдельной сессии браузера: копия
 * расшаренного профиля, корень Cal ID F_SUPERDUTY_1112_67LCA на вкладках PUBLIC и DRAFT и уборка копии.
 */
export class DeleteSourceRecipient extends ReplaceSharedRecipient {
  /** Идентификатор расшаренного профиля в аккаунте получателя. */
  sharedSourceId: number | undefined;

  /** Идентификатор копии техника B. */
  copyId: number | undefined;

  /**
   * Находит строку профиля таблицы получателя по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит пункт открытого меню 3dot по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку 3dot на вкладке "INFO" профиля.
   * @returns Локатор иконки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит окно "Create a copy".
   * @returns Локатор компонента окна.
   */
  get copyModal(): Locator {
    return this.page.locator('app-copy-ecu-profile-modal');
  }

  /**
   * Находит заголовок окна "PROFILE CREATED".
   * @returns Локатор заголовка; хост app-info-modal стенд считает скрытым.
   */
  get createdTitle(): Locator {
    return this.page
      .locator('app-info-modal .app-modal__content app-modal-title .title')
      .filter({ hasText: data.createdModalTitle });
  }

  /**
   * Находит видимую кнопку окна по тексту.
   * @param host Селектор компонента окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Читает полный список корня Cal ID получателя на вкладке PUBLIC или DRAFT через API.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Профили корня Cal ID.
   */
  async readFolderProfiles(kind: FolderKind): Promise<ListedProfile[]> {
    const path = data.api.buildFullList(kind);
    return test.step(`Прочитать список папки получателя [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, recipientData.recipientCredentials.baseUrl).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Открывает корень Cal ID получателя на вкладке PUBLIC или DRAFT и дожидается ответа его списка.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Профили из ответа списка таблицы.
   */
  async openFolder(kind: FolderKind): Promise<ListedProfile[]> {
    const path = data.api.buildList(kind);
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === path &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.apiTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(data.routes.buildRoot(kind));
    return test.step(`Дождаться списка папки получателя [путь=${path}]`, async () =>
      ((await (await listed).json()) as { profiles?: ListedProfile[] }).profiles ?? []);
  }

  /**
   * Preconditions получателя: дожидается расшаренного профиля и запоминает его id.
   */
  async resolveSharedSource(): Promise<void> {
    await this.waitForSharedProfile(data.sourceName);
    const shared = (await this.readFolderProfiles('public')).find(
      (profile) => profile.name === data.sourceName,
    );
    if (!shared) throw new Error(`Нет профиля "${data.sourceName}" у получателя`);
    this.sharedSourceId = shared.id;
  }

  /**
   * Preconditions получателя: копия расшаренного профиля через 3dot → "Copy" со снятым
   * "Open in editor" и "Create"; стенд кладёт копию в корень Cal ID на вкладке DRAFT.
   */
  async createRecipientCopy(): Promise<void> {
    const sourceId = this.sharedSourceId;
    if (sourceId === undefined) throw new Error('Расшаренный профиль не найден у получателя');
    await this.openRoute(data.routes.buildInfo('public', sourceId));
    await this.click(this.infoMenuButton);
    const named = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
      { timeout: data.apiTimeoutMs },
    );
    named.catch(() => undefined);
    await this.click(this.getMenuItem(data.copyOption));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    const checkbox = this.copyModal.locator('app-check-box.open-in-editor');
    await this.waitFor(checkbox.locator('.icon.checked'));
    await this.click(checkbox);
    await this.checkElementCount(checkbox.locator('.icon.checked'), 0);
    await this.fill(
      this.copyModal.locator('input[formcontrolname="name"]'),
      data.recipientCopyName,
    );
    const created = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      { timeout: data.copyTimeoutMs },
    );
    created.catch(() => undefined);
    await this.click(this.getModalButton('app-copy-ecu-profile-modal', 'Create'));
    // Стенд иногда отвечает на копирование дольше минуты или показывает "REQUEST NOT COMPLETED",
    // но копия всё равно создаётся: ждём ответа или окна, затем ищем копию по имени в DRAFT.
    const infoTitle = this.page.locator(
      'app-info-modal .app-modal__content app-modal-title .title',
    );
    await test.step(`Дождаться результата копирования [профиль=${data.recipientCopyName}]`, () =>
      Promise.race([
        created.then(
          () => undefined,
          () => undefined,
        ),
        infoTitle
          .first()
          .waitFor({ timeout: data.copyTimeoutMs })
          .catch(() => undefined),
      ]));
    await this.waitFor(infoTitle.first());
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(infoTitle.first(), 'detached');
    await test.step(`Дождаться копии получателя на вкладке DRAFT [профиль=${data.recipientCopyName}]`, () =>
      expect(async () => {
        this.copyId = (await this.readFolderProfiles('draft')).find(
          (profile) => profile.name === data.recipientCopyName,
        )?.id;
        expect(this.copyId, `копия "${data.recipientCopyName}" в DRAFT`).toBeDefined();
      }).toPass({ timeout: data.copyTimeoutMs, intervals: data.recipientPollMs }));
  }

  /**
   * Дожидается, пока профиль пропадёт из списка папки получателя (стенд снимает шару не мгновенно);
   * результат не проверяет — проверка выполняется отдельным шагом сценария.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param id Идентификатор профиля.
   */
  async waitForProfileGone(kind: FolderKind, id: number): Promise<void> {
    await test.step(`Дождаться обновления списка получателя [вкладка=${kind}, профиль=${id}]`, () =>
      expect
        .poll(async () => (await this.readFolderProfiles(kind)).some((item) => item.id === id), {
          intervals: data.recipientPollMs,
          timeout: data.recipientSyncMs,
        })
        .toBe(false)
        .catch(() => undefined));
  }

  /**
   * Прокручивает подгружаемую порциями таблицу папки, пока строка не появится.
   * @param row Строка профиля.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await test.step(`Прокрутить таблицу получателя до строки [локатор=${row}]`, () =>
      expect(async () => {
        if ((await row.count()) === 0) await this.listRows.last().scrollIntoViewIfNeeded();
        await row.waitFor({ state: 'attached', timeout: data.rowScrollAttemptMs });
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Cleanup получателя: удаляет свою копию кейса, если она осталась (тест упал до удаления источника).
   */
  async deleteLeftoverCopy(): Promise<void> {
    const left = (await this.readFolderProfiles('draft')).filter(
      (profile) => profile.name === data.recipientCopyName && isRunName(profile.name),
    );
    for (const profile of left) {
      await this.openFolder('draft');
      const row = this.getRowById(profile.id);
      await this.scrollToRow(row);
      await this.hover(row);
      await this.click(row.locator('app-context-menu .dropdown-icon'));
      await this.click(this.getMenuItem(data.deleteOption));
      const deleted = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === data.api.deleteItems,
        { timeout: data.apiTimeoutMs },
      );
      deleted.catch(() => undefined);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
      await test.step(`Дождаться удаления копии получателя [профиль=${profile.id}]`, () => deleted);
      await this.waitFor(row, 'detached');
    }
  }
}
