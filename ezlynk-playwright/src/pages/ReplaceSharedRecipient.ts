import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_REPLACE_SHARED as data } from '../testdata/ecuProfileReplaceShared.js';
import { SWITCH_CUSTOM_CONFIG as recipientData } from '../testdata/switchCustomConfig.js';
import { SwitchCustomConfigRecipient } from './SwitchCustomConfigRecipient.js';

/** Ответ списка корневой папки Cal ID получателя: профили и папки. */
export type ReplaceSharedRootList = {
  profiles?: { id: number; name: string }[];
  folders?: { id: number; name: string }[];
};

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900515-001 в отдельной сессии браузера: вход
 * (из базового получателя), ожидание расшаренного профиля и корневая Public-папка Cal ID.
 */
export class ReplaceSharedRecipient extends SwitchCustomConfigRecipient {
  /**
   * Находит строки таблицы папки Cal ID получателя.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице получателя по имени.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Preconditions получателя: дожидается расшаренного профиля в корне Cal ID (шара появляется
   * у получателя с задержкой).
   * @param name Имя расшаренного профиля.
   */
  async waitForSharedProfile(name: string): Promise<void> {
    await test.step(`Дождаться профиля в корне получателя [профиль=${name}, ожидание_мс=${recipientData.recipientWaitMs}]`, () =>
      expect
        .poll(async () => (await this.readRootProfiles()).some((item) => item.name === name), {
          message: `расшаренный профиль "${name}" появился в корне Cal ID получателя`,
          intervals: [recipientData.recipientPollMs],
          timeout: recipientData.recipientWaitMs,
        })
        .toBe(true));
  }

  /**
   * Открывает корневую Public-папку Cal ID и дожидается её списка и первой строки таблицы:
   * у получателя в корне всегда есть другие профили.
   * @returns Профили и папки корневой папки Cal ID получателя.
   */
  async openCalIdRoot(): Promise<ReplaceSharedRootList> {
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}`);
    const body =
      await test.step(`Дождаться списка папки получателя [путь=${data.api.list}]`, async () =>
        (await (await listed).json()) as ReplaceSharedRootList);
    await test.step(`Дождаться строк таблицы получателя [локатор=${this.listRows}]`, () =>
      this.listRows.first().waitFor({ timeout: data.slowResponseTimeoutMs }));
    return body;
  }
}
