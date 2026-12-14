import { REPLACE_NEW_RECIPIENT_FOLDER as data } from '../testdata/replaceNewRecipientFolder.js';
import { isRunName } from '../testdata/runData.js';
import { ReplaceRecipientFolderRecipient } from './ReplaceRecipientFolderRecipient.js';

/**
 * Техник-получатель B кейса AA-900533-001 в отдельной сессии браузера: своя папка "AA-900533 recipient"
 * в корне Cal ID, перемещение в неё расшаренного исходного профиля, просмотр и уборка этой папки.
 */
export class ReplaceNewRecipientFolderRecipient extends ReplaceRecipientFolderRecipient {
  private caseFolderId: number | undefined;

  /**
   * Возвращает идентификатор папки получателя, созданной в Preconditions.
   * @returns Идентификатор папки.
   */
  override get folderId(): number {
    if (this.caseFolderId === undefined) throw new Error('Папка получателя не создана');
    return this.caseFolderId;
  }

  /**
   * Preconditions получателя: дожидается расшаренного исходного профиля в корне Cal ID, создаёт папку
   * "AA-900533 recipient" через "+ New" → "Create folder" и перемещает профиль в неё через 3dot → "Move".
   * @param sharedName Имя расшаренного исходного профиля.
   */
  override async prepareRecipientFolder(sharedName: string): Promise<void> {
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
    this.caseFolderId = folder.id;
    await this.mover.submitProfileMove(shared.id, name);
    const inner = (await this.mover.readCalIdList(folder.id)).profiles ?? [];
    if (!inner.some((item) => item.name === sharedName))
      throw new Error(`Профиль "${sharedName}" не перемещён в папку получателя`);
  }

  /**
   * Cleanup получателя: удаляет свою папку "AA-900533 recipient" (с меткой прогона) через 3dot →
   * "Delete" и "Delete" в окне "DELETE 1 ITEM". Папка с чужими элементами не удаляется.
   */
  override async deleteRecipientFolders(): Promise<void> {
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
    this.caseFolderId = undefined;
  }
}
