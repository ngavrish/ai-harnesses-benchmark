import { ECU_PROFILE_CREATION as creationData } from '../testdata/ecuProfileCreation.js';
import { SHARE_ROOT_FLATTENING as data } from '../testdata/shareRootFlattening.js';
import { EcuProfileRenamePage } from './EcuProfileRenamePage.js';

/** Профиль или папка из ответа списка корня Cal ID. */
type ListedItem = { id: number; name: string };

/** Ответ списка корня Cal ID: профили и папки. */
type FullList = { profiles?: ListedItem[]; folders?: ListedItem[] };

/**
 * Подготовка кейса AA-900492-001 в сессии техника A: public-копии профилей стенда через вкладку "INFO"
 * (Copy без редактора → DRAFT → Publish в корень) и удаление своих копий из корней PUBLIC и DRAFT.
 */
export class ShareRootFlatteningCopyCreator extends EcuProfileRenamePage {
  /**
   * Читает полный список корня Cal ID через API стенда в сессии техника A.
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Профили и папки корня.
   */
  async readFullList(folder: 'public' | 'draft'): Promise<FullList> {
    return (await this.fetchStandJson(data.buildFullListPath(folder))) as FullList;
  }

  /**
   * Находит id public-профиля корня Cal ID по точному имени.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async findPublicProfileId(name: string): Promise<number> {
    const { profiles = [] } = await this.readFullList('public');
    return this.getKnownProfileId(profiles.find((profile) => profile.name === name)?.id, name);
  }

  /**
   * Создаёт public-копию профиля корня Cal ID: 3dot вкладки "INFO" → "Copy" без "Open in editor" →
   * "Create" → "OK", затем "Publish" копии в корень Cal ID.
   * @param sourceName Имя копируемого профиля стенда.
   * @param copyName Имя копии с меткой прогона.
   * @returns Идентификатор опубликованной копии.
   */
  async createPublicCopy(sourceName: string, copyName: string): Promise<number> {
    const sourceId = await this.findPublicProfileId(sourceName);
    await this.openRoute(data.routes.buildInfo('public', sourceId));
    await this.click(this.infoMenuButton);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    const copyId = await this.createCopy(copyName, sourceId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
    await this.publishDraftProfile(copyId);
    return copyId;
  }

  /**
   * Удаляет профиль через 3dot вкладки "INFO" → "Delete" и "Delete" в окне подтверждения.
   * @param folder Вкладка, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileFromInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo(folder, id));
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.deleteOption));
    const deleted = this.startSlowResponseWait(
      creationData.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === creationData.api.deleteItems,
      creationData.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
    await this.checkEqual((await deleted()).ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет копии кейса текущего прогона из корней Cal ID на вкладках PUBLIC и DRAFT.
   */
  async deleteRunProfiles(): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readFullList(folder);
      for (const profile of profiles.filter((item) => data.isCaseName(item.name)))
        await this.deleteProfileFromInfo(folder, profile.id);
    }
  }
}
