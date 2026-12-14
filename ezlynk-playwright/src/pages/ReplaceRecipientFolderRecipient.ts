import { expect, test, type Page, type Response } from '@playwright/test';
import { REPLACE_RECIPIENT_FOLDER as data } from '../testdata/replaceRecipientFolder.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w2.js';
import { ReplaceSharedRecipient } from './ReplaceSharedRecipient.js';

/** Элемент списка папки Cal ID получателя. */
type ListedItem = { id: number; name: string };

/**
 * Техник-получатель B кейса AA-900516-001 в отдельной сессии браузера: своя вложенная папка
 * в корне Cal ID, перемещение в неё расшаренного исходного профиля, просмотр и уборка этой папки.
 */
export class ReplaceRecipientFolderRecipient extends ReplaceSharedRecipient {
  /** Папки Cal ID и окно "MOVE 1 ITEM TO" в сессии техника B. */
  readonly mover: EcuProfileNewSharePage;

  private recipientFolderId: number | undefined;

  /**
   * Связывает получателя с браузерной страницей техника B.
   * @param page Браузерная страница техника B.
   */
  constructor(page: Page) {
    super(page);
    this.mover = new EcuProfileNewSharePage(page, 0);
  }

  /**
   * Возвращает идентификатор папки получателя, созданной в Preconditions.
   * @returns Идентификатор папки.
   */
  get folderId(): number {
    if (this.recipientFolderId === undefined) throw new Error('Папка получателя не создана');
    return this.recipientFolderId;
  }

  /**
   * Preconditions получателя: дожидается расшаренного исходного профиля в корне Cal ID, создаёт
   * свою папку через "+ New" → "Create folder" и перемещает профиль в неё через 3dot → "Move".
   * @param sharedName Имя расшаренного исходного профиля.
   */
  async prepareRecipientFolder(sharedName: string): Promise<void> {
    await this.waitForSharedProfile(sharedName);
    const shared = (await this.readRootProfiles()).find((item) => item.name === sharedName);
    if (!shared) throw new Error(`Нет профиля "${sharedName}" в корне Cal ID получателя`);
    const name = data.recipientFolderName;
    await this.mover.openCalIdRoot();
    await this.mover.createCaseFolder(name);
    const folder = ((await this.mover.readCalIdList()).folders ?? []).find(
      (item) => item.name === name,
    );
    if (!folder) throw new Error(`Нет папки "${name}" в корне Cal ID получателя`);
    this.recipientFolderId = folder.id;
    await this.mover.submitProfileMove(shared.id, name);
    const inner = (await this.mover.readCalIdList(folder.id)).profiles ?? [];
    if (!inner.some((item) => item.name === sharedName))
      throw new Error(`Профиль "${sharedName}" не перемещён в папку получателя`);
  }

  /**
   * Дожидается, пока стенд применит замену в папке получателя: профиль замены появился. Истечение
   * ожидания не прерывает тест: состояние папки затем проверяют шаги пункта 4.1.
   * @param replacementName Имя профиля замены.
   */
  async waitForReplacementInFolder(replacementName: string): Promise<void> {
    const { folderId } = this;
    await test.step(`Дождаться профиля в папке получателя [профиль=${replacementName}, ожидание_мс=${data.recipientWaitMs}]`, () =>
      this.pollReplacementInFolder(folderId, replacementName).catch(() => undefined));
  }

  /**
   * Опрашивает список папки получателя, пока в нём не появится профиль замены.
   * @param folderId Идентификатор папки получателя.
   * @param replacementName Имя профиля замены.
   */
  async pollReplacementInFolder(folderId: number, replacementName: string): Promise<void> {
    await expect
      .poll(
        async () =>
          ((await this.mover.readCalIdList(folderId)).profiles ?? []).some(
            (item) => item.name === replacementName,
          ),
        {
          message: `профиль замены "${replacementName}" появился в папке получателя`,
          intervals: [data.recipientPollMs],
          timeout: data.recipientWaitMs,
        },
      )
      .toBe(true);
  }

  /**
   * Открывает папку получателя и дожидается её списка и первой строки таблицы.
   * @returns Профили папки из ответа списка.
   */
  async openRecipientFolder(): Promise<ListedItem[]> {
    const { folderId } = this;
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('folderId') === String(folderId) &&
          response.ok()
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(data.routes.buildFolder(folderId));
    const body =
      await test.step(`Дождаться списка папки получателя [папка=${folderId}]`, async () =>
        (await (await listed).json()) as { profiles?: ListedItem[] });
    await test.step(`Дождаться строк таблицы получателя [локатор=${this.listRows}]`, () =>
      this.listRows.first().waitFor({ timeout: data.slowResponseTimeoutMs }));
    return body.profiles ?? [];
  }

  /**
   * Cleanup получателя: удаляет свою папку (с меткой прогона) через 3dot → "Delete". Папка удаляется,
   * только если в ней нет чужих элементов.
   */
  async deleteRecipientFolders(): Promise<void> {
    const name = data.recipientFolderName;
    let leftover = (await this.mover.openCalIdRoot()).find(
      (folder) => folder.name === name && isRunName(folder.name),
    );
    while (leftover) {
      const inner = await this.mover.readCalIdList(leftover.id);
      const foreign = [...(inner.folders ?? []), ...(inner.profiles ?? [])].filter(
        (item) => !isRunName(item.name),
      );
      if (foreign.length) throw new Error(`В папке "${name}" лежат чужие элементы — не удаляю`);
      await this.mover.deleteFolderWithMenu(leftover.id);
      leftover = (await this.mover.openCalIdRoot()).find((folder) => folder.name === name);
    }
    this.recipientFolderId = undefined;
  }
}
