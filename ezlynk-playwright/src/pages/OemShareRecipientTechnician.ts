import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_OEM_SHARE as data } from '../testdata/ecuProfileOemShare.js';
import { expect } from '../ui/failureEvidence.js';
import { ShareRecipientTechnician, type RecipientList } from './ShareRecipientTechnician.js';

/** Код успешного ответа входа POST /api/account/login. */
const LOGIN_OK = 'OK';

/**
 * Техник B кейса AA-900491-001 ("AAT-ECU Tech B", {{TECH_B_EMAIL}}) в отдельной сессии браузера:
 * корневая папка Cal ID F_SUPERDUTY_1112_67LCA с полученным профилем.
 */
export class OemShareRecipientTechnician extends ShareRecipientTechnician {
  /**
   * Preconditions получателя: вход техником B и портал TECHNICIAN.
   */
  override async prepareRecipient(): Promise<void> {
    const email = data.readEnv('TECH_B_EMAIL');
    const code = await this.submitLogin(email, data.readEnv('TECH_B_PASSWORD'));
    if (code !== LOGIN_OK) throw new Error(`Вход техника B не выполнен: код ${code}`);
    this.email = email;
    await this.openTechnicianPortal();
  }

  /**
   * Находит строки таблицы public-папки Cal ID получателя.
   * @returns Локатор строк таблицы.
   */
  get folderRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Открывает корневую папку Cal ID public-профилей и дожидается её списка и первой строки
   * (у техника B на этой странице нет вкладок PUBLIC/DRAFT).
   * @returns Профили и папки корневой папки Cal ID получателя.
   */
  override async openCalIdRoot(): Promise<RecipientList> {
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(data.routes.publicFolder);
    const body =
      await test.step(`Дождаться списка папки получателя [путь=${data.api.publicList}]`, async () =>
        (await (await listed).json()) as RecipientList);
    await test.step(`Дождаться строк таблицы получателя [путь=${data.routes.publicFolder}]`, () =>
      this.folderRows.first().waitFor({ timeout: data.loadTimeoutMs }));
    return body;
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку профиля.
   * @param name Имя профиля.
   */
  async scrollToProfile(name: string): Promise<void> {
    const row = this.getProfileRow(name);
    await test.step(`Прокрутить таблицу до профиля [имя=${name}]`, async () => {
      await expect(async () => {
        if (!(await row.count())) {
          const last = this.folderRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await row.first().scrollIntoViewIfNeeded();
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }
}
