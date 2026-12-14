import { expect, test, type Locator } from '@playwright/test';
import { REPLACE_RECIPIENT_FOLDER as data } from '../testdata/replaceRecipientFolder.w8.js';
import { ReplaceRecipientFolderBasePage } from './ReplaceRecipientFolderBasePage.js';

/**
 * Техник-получатель B кейса AA-900516-001 в отдельной сессии браузера, только через UI: ожидание
 * расшаренного исходного профиля в корне Cal ID (прокрутка списка), своя вложенная папка, перемещение
 * в неё профиля через 3dot → "Move", просмотр папки и удаление своей папки по id.
 */
export class ReplaceRecipientFolderRecipient extends ReplaceRecipientFolderBasePage {
  private recipientFolderId: number | undefined;

  /**
   * Возвращает идентификатор папки получателя, созданной в Preconditions.
   * @returns Идентификатор папки.
   */
  get folderId(): number {
    if (this.recipientFolderId === undefined) throw new Error('Папка получателя не создана');
    return this.recipientFolderId;
  }

  /**
   * Находит строку профиля в таблице получателя по имени.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  override getProfileRow(name: string): Locator {
    return this.getNamedRow('profile', name);
  }

  /**
   * Выполняет вход техником B и выходит из выбора портала кнопкой "Access now".
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    const emailInput = this.page.locator('input[name="email"]');
    // Под параллельной нагрузкой стенд иногда не отдаёт страницу входа: открываем её заново.
    for (let attempt = 1; attempt <= data.loginAttempts; attempt += 1) {
      const isOpened = await test
        .step(
          `Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}, попытка=${attempt}]`,
          async () => {
            await this.page.goto(baseUrl, { timeout: data.slowResponseTimeoutMs });
            await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
          },
        )
        .then(
          () => true,
          (error: unknown) => {
            if (attempt === data.loginAttempts) throw error;
            return false;
          },
        );
      if (isOpened) break;
    }
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, () =>
      this.page.waitForURL(/\/wp\//, { timeout: data.slowResponseTimeoutMs }));
    if (!this.page.url().includes('/wp/onboarding')) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${'/wp/onboarding'}]`, () =>
      this.page.waitForURL(
        (url) => url.pathname.startsWith('/wp/') && !url.pathname.startsWith('/wp/onboarding'),
        { timeout: data.slowResponseTimeoutMs, waitUntil: 'commit' },
      ));
  }

  /**
   * Дожидается расшаренного профиля в корне Cal ID получателя (шара появляется с задержкой): корень
   * открывается заново, и своя строка ищется прокруткой с догрузкой порций.
   * @param name Имя расшаренного профиля.
   * @returns Идентификатор расшаренного профиля у получателя (у получателя своя запись).
   */
  async waitForSharedProfile(name: string): Promise<number> {
    let id: number | undefined;
    await test.step(`Дождаться профиля в корне получателя [профиль=${name}, ожидание_мс=${data.sharedWaitMs}]`, () =>
      expect
        .poll(
          async () => {
            id = await this.findRootRowId('profile', name);
            return id !== undefined;
          },
          {
            message: `расшаренный профиль "${name}" появился в корне Cal ID получателя`,
            intervals: [data.recipientPollMs],
            timeout: data.sharedWaitMs,
          },
        )
        .toBe(true));
    if (id === undefined) throw new Error(`Нет профиля "${name}" в корне Cal ID получателя`);
    return id;
  }

  /**
   * Preconditions получателя: дожидается расшаренного исходного профиля в корне Cal ID, создаёт
   * свою папку через "+ New" → "Create folder" и перемещает профиль в неё через 3dot → "Move".
   * @param sharedName Имя расшаренного исходного профиля.
   */
  async prepareRecipientFolder(sharedName: string): Promise<void> {
    const sharedId = await this.waitForSharedProfile(sharedName);
    const name = data.recipientFolderName;
    this.recipientFolderId = await this.createRootFolder(name);
    try {
      await this.submitProfileMove(sharedId, name);
    } catch (error) {
      // Стенд под нагрузкой иногда не отвечает на Move: если профиль ещё не в папке, Move повторяется.
      test.info().annotations.push({ type: 'stand-retry', description: `Move: ${error}` });
      if (!(await this.readFolderNames(this.recipientFolderId)).includes(sharedName))
        await this.submitProfileMove(sharedId, name);
    }
    const inner = await this.readFolderNames(this.recipientFolderId);
    if (!inner.includes(sharedName))
      throw new Error(`Профиль "${sharedName}" не перемещён в папку получателя`);
  }

  /**
   * Дожидается, пока стенд применит замену в папке получателя: профиль замены появился на экране.
   * Истечение ожидания не прерывает тест: состояние папки затем проверяют шаги пункта 4.1.
   * @param replacementName Имя профиля замены.
   */
  async waitForReplacementInFolder(replacementName: string): Promise<void> {
    const { folderId } = this;
    await test.step(`Дождаться профиля в папке получателя [профиль=${replacementName}, ожидание_мс=${data.recipientWaitMs}]`, () =>
      expect
        .poll(async () => (await this.readFolderNames(folderId)).includes(replacementName), {
          message: `профиль замены "${replacementName}" появился в папке получателя`,
          intervals: [data.recipientPollMs],
          timeout: data.recipientWaitMs,
        })
        .toBe(true)
        .catch(() => undefined));
  }

  /**
   * Открывает папку получателя и читает с экрана имена её записей.
   * @returns Имена записей папки в таблице.
   */
  async openRecipientFolder(): Promise<string[]> {
    return this.readFolderNames(this.folderId);
  }

  /**
   * Cleanup получателя: удаляет свою папку этого прогона по id через 3dot → "Delete". Папка с чужими
   * записями не удаляется.
   */
  async deleteRecipientFolders(): Promise<void> {
    const id = this.recipientFolderId;
    if (id === undefined) return;
    await this.deleteOwnFolderById(id);
    this.recipientFolderId = undefined;
  }
}
