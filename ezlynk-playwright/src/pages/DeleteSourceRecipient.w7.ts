import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_DELETE_SOURCE as data } from '../testdata/ecuProfileDeleteSource.w7.js';
import {
  createInfoCopy,
  deleteOwnProfileById,
  findProfileIdByName,
  getNamedProfileRow,
  getProfileRowById,
  openSortedRootAtRow,
  readRowId,
} from './deleteSourceSteps.js';
import { ReplaceNewSharedRecipient } from './ReplaceNewSharedRecipient.js';

type FolderKind = 'public' | 'draft';

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900543-001 в отдельной сессии браузера: копия
 * расшаренного профиля, корень Cal ID F_SUPERDUTY_1112_67LCA на вкладках PUBLIC и DRAFT и уборка копии.
 * Всё через UI: строки ищутся прокруткой таблицы с догрузкой порций, id — из test-id строк.
 */
export class DeleteSourceRecipient extends ReplaceNewSharedRecipient {
  /** Идентификатор расшаренного профиля в аккаунте получателя. */
  private sharedSourceId: number | undefined;

  /** Идентификатор копии техника B. */
  private copyId: number | undefined;

  /** Копия создавалась этим прогоном: уборка ищет её, даже если id не получен. */
  private copyRequested = false;

  /**
   * Возвращает id расшаренного профиля и копии получателя из Preconditions.
   * @returns Идентификаторы расшаренного профиля и копии.
   */
  get preparedIds(): { sharedId: number; copyId: number } {
    const sharedId = this.sharedSourceId;
    const copyId = this.copyId;
    if (sharedId === undefined || copyId === undefined)
      throw new Error('Preconditions техника B не выполнены');
    return { sharedId, copyId };
  }

  /**
   * Находит строку профиля таблицы получателя по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return getProfileRowById(this.page, id);
  }

  /**
   * Preconditions получателя: дожидается расшаренного профиля в корне Cal ID и читает его id со строки.
   */
  async resolveSharedSource(): Promise<void> {
    await this.waitForSharedProfile(data.sourceName);
    this.sharedSourceId = await readRowId(this, getNamedProfileRow(this.page, data.sourceName));
  }

  /**
   * Preconditions получателя: копия расшаренного профиля через 3dot → "Copy" со снятым
   * "Open in editor" и "Create"; стенд кладёт копию в корень Cal ID на вкладке DRAFT.
   */
  async createRecipientCopy(): Promise<void> {
    const sharedId = this.sharedSourceId;
    if (sharedId === undefined) throw new Error('Расшаренный профиль не найден у получателя');
    this.copyRequested = true;
    this.copyId = await createInfoCopy(this, 'public', sharedId, data.recipientCopyName);
  }

  /**
   * Дожидается, пока строка пропадёт из корня Cal ID получателя (стенд снимает шару не мгновенно),
   * открывая папку заново и догружая все порции.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param row Строка профиля.
   * @returns true, если строка всё ещё есть в таблице после ожидания.
   */
  async waitForRowGone(kind: FolderKind, row: Locator): Promise<boolean> {
    const deadline = Date.now() + data.recipientSyncMs;
    return test.step(`Дождаться обновления таблицы получателя [вкладка=${kind}, строка=${row}]`, async () => {
      let isListed = await openSortedRootAtRow(this, kind, row);
      while (isListed && Date.now() < deadline)
        isListed = await openSortedRootAtRow(this, kind, row);
      return isListed;
    });
  }

  /**
   * Cleanup получателя: удаляет свою копию кейса по id через UI, если она осталась (тест упал до
   * удаления источника).
   */
  async deleteLeftoverCopy(): Promise<void> {
    if (!this.copyRequested) return;
    // Копия ищется прокруткой своей папки: после удаления источника стенд убирает её сам.
    const id =
      this.copyId !== undefined
        ? await openSortedRootAtRow(this, 'draft', this.getProfileRowById(this.copyId)).then(
            (isListed) => (isListed ? this.copyId : undefined),
          )
        : await findProfileIdByName(this, 'draft', data.recipientCopyName);
    if (id !== undefined) await deleteOwnProfileById(this, id);
    this.copyId = undefined;
  }
}
