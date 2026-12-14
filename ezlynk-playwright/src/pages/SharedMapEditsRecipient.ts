import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARED_MAP_EDITS as data } from '../testdata/ecuProfileSharedMapEdits.js';
import { expect } from '../uiFixtures.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.js';
import { formatExactText, SharedMapEditsViewer } from './SharedMapEditsViewer.js';

/**
 * Техник B кейса AA-900762-001 в отдельной сессии браузера: подтверждённый техник прогона,
 * корневая папка Cal ID F_SUPERDUTY_1112_67LCA и ECU Editor расшаренного профиля 1.
 */
export class SharedMapEditsRecipient extends ShareRecipientTechnician {
  /** Просмотр ECU Editor профиля 1 в сессии техника B. */
  private viewer: SharedMapEditsViewer | undefined;

  /**
   * Построитель адресов техника B по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника B из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN, если вход привёл на выбор портала, и дожидается
   * портала техника B с тайм-аутом долгих операций: после входа портал грузится долго.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника B [ссылка=${this.customersLink}]`, () =>
      this.customersLink.waitFor({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Находит строку профиля 1 в корне папки Cal ID техника B.
   * @returns Локатор строки профиля.
   */
  get sharedProfileRow(): Locator {
    return this.getProfileRow(data.profileName);
  }

  /**
   * Возвращает просмотр открытого ECU Editor техника B.
   * @returns Просмотр редактора.
   */
  get sharedEditor(): SharedMapEditsViewer {
    if (!this.viewer) throw new Error('ECU Editor техника B не открыт');
    return this.viewer;
  }

  /**
   * Открывает корень папки Cal ID техника B, пока в нём не появится расшаренный профиль 1.
   * У нового техника B без своих профилей вкладок "PUBLIC"/"DRAFT" нет, поэтому ожидается
   * только строка профиля.
   */
  async openSharedProfileList(): Promise<void> {
    const row = this.sharedProfileRow;
    await test.step(`Дождаться профиля в списке техника B [профиль=${data.profileName}]`, () =>
      expect(async () => {
        await this.openRoute(shareData.routes.calIdRoot);
        await row.waitFor({ state: 'visible', timeout: 15_000 });
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Шаг 3: открывает профиль 1 в ECU Editor (3dot строки → "Open in Editor", новая вкладка).
   * @returns Просмотр открытого редактора.
   */
  async openSharedProfileEditor(): Promise<SharedMapEditsViewer> {
    const row = this.sharedProfileRow;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: formatExactText(data.menu.openInEditor) }),
    );
    const editor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
    const viewer = new SharedMapEditsViewer(this.page);
    this.viewer = viewer;
    await viewer.attachOpenedEditor(editor);
    return viewer;
  }

  /**
   * Cleanup техника B: закрывает вкладку ECU Editor, если она открыта.
   */
  async closeSharedEditor(): Promise<void> {
    const editor = this.viewer?.editorPage;
    this.viewer = undefined;
    if (!editor || editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor техника B [путь=${new URL(editor.url()).pathname}]`, () =>
      editor.close());
  }
}
