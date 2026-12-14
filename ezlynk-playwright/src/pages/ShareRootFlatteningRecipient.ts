import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARE_ROOT_FLATTENING as data } from '../testdata/shareRootFlattening.js';
import { ShareRecipientTechnician, type RecipientList } from './ShareRecipientTechnician.js';

/**
 * Техник-получатель кейса AA-900492-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900492 tech" и корневая папка Cal ID на вкладке "PUBLIC (N)".
 */
export class ShareRootFlatteningRecipient extends ShareRecipientTechnician {
  /**
   * Построитель адресов получателя кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" получателя из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Находит строки папок таблицы получателя, имя которых начинается с заданного текста.
   * @param prefix Начало имени папки.
   * @returns Локатор строк папок.
   */
  getFolderRowsByPrefix(prefix: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_folder_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title^="${prefix}"]`) });
  }

  /**
   * Открывает корневую папку Cal ID на вкладке "PUBLIC (N)" и дожидается её списка и таблицы.
   * Строки профилей не ожидаются: их видимость — проверка пункта 9.1.
   * @returns Профили и папки корневой папки Cal ID получателя.
   */
  override async openCalIdRoot(): Promise<RecipientList> {
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === shareData.api.list &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: shareData.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(shareData.routes.calIdRoot);
    const body =
      await test.step(`Дождаться списка папки получателя [путь=${shareData.api.list}]`, async () =>
        (await (await listed).json()) as RecipientList);
    await this.waitFor(this.page.locator('app-table-body'), 'attached');
    return body;
  }
}
