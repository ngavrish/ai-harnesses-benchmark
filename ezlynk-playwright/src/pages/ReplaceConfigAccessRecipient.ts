import { expect, test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_REPLACE_CONFIG_ACCESS as data } from '../testdata/ecuProfileReplaceConfigAccess.js';
import { ReplaceSharedRecipient } from './ReplaceSharedRecipient.js';
import { formatExactText } from './SharedCustomTierMapsRecipient.js';

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900539-001 в отдельной сессии браузера: вход и
 * ожидание шары (из базового получателя), новый профиль в корне Cal ID и его ECU Editor.
 */
export class ReplaceConfigAccessRecipient extends ReplaceSharedRecipient {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private configCaseEditor: Page | undefined;

  /**
   * Возвращает открытую вкладку ECU Editor получателя.
   * @returns Страница редактора.
   */
  get configCaseEditorPage(): Page {
    if (!this.configCaseEditor) throw new Error('ECU Editor получателя не открыт');
    return this.configCaseEditor;
  }

  /**
   * Находит строку профиля в таблице корня Cal ID получателя по id.
   * @param id Идентификатор профиля у получателя.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Дожидается профиля в корне Cal ID получателя и возвращает его id у получателя.
   * @param name Имя профиля.
   * @returns Идентификатор профиля у получателя.
   */
  async findSharedProfileId(name: string): Promise<number> {
    await this.waitForSharedProfile(name);
    const profile = (await this.readRootProfiles()).find((item) => item.name === name);
    if (!profile) throw new Error(`Нет профиля "${name}" в корне Cal ID получателя`);
    return profile.id;
  }

  /**
   * Открывает корень Cal ID и прокручивает таблицу до строки профиля: строки подгружаются порциями.
   * @param id Идентификатор профиля у получателя.
   * @returns Локатор строки профиля.
   */
  async scrollToProfileRow(id: number): Promise<Locator> {
    await this.openCalIdRoot();
    const row = this.getProfileRowById(id);
    const rows = this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]');
    await test.step(`Прокрутить таблицу до строки профиля [id=${id}]`, () =>
      expect(async () => {
        if (!(await row.isVisible())) await rows.last().scrollIntoViewIfNeeded();
        await row.waitFor({ timeout: data.scrollAttemptMs });
      }).toPass({ timeout: data.slowResponseTimeoutMs }));
    await row.scrollIntoViewIfNeeded();
    return row;
  }

  /**
   * Открывает профиль в ECU Editor: меню 3dot строки профиля → "Open in Editor" (новая вкладка).
   * @param name Имя профиля.
   */
  async openProfileInEditor(name: string): Promise<void> {
    await this.closeConfigCaseEditor();
    const row = await this.scrollToProfileRow(await this.findSharedProfileId(name));
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: data.slowResponseTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: formatExactText(data.options.openInEditor) }),
    );
    this.configCaseEditor = await test.step(`Дождаться вкладки ECU Editor [профиль=${name}]`, () =>
      opened);
  }

  /**
   * Дожидается дерева мап ECU Editor: не меньше expected узлов и одинаковое число на двух опросах
   * подряд; затем читает id каталога всех узлов. Несовпадение с каталогом покажет проверка шага.
   * @param expected Число узлов каталога мап профиля.
   * @returns Отсортированные id узлов дерева.
   */
  async readTreeNodeIds(expected: number): Promise<number[]> {
    const editor = this.configCaseEditorPage;
    const titles = editor.locator(data.treeNodeTitles);
    await test.step(`Дождаться дерева мап ECU Editor [узлов_не_меньше=${expected}]`, () =>
      titles.first().waitFor({ state: 'attached', timeout: data.slowResponseTimeoutMs }));
    await test.step(`Дождаться стабильного дерева ECU Editor [узлов_не_меньше=${expected}]`, () =>
      editor
        .waitForFunction(
          ({ selector, min }) => {
            const holder = window as unknown as { aa900539TreeCount?: number };
            const count = document.querySelectorAll(selector).length;
            const stable = count >= min && count === holder.aa900539TreeCount;
            holder.aa900539TreeCount = count;
            return stable;
          },
          { selector: data.treeNodeTitles, min: expected },
          { timeout: data.slowResponseTimeoutMs, polling: data.treePollingMs },
        )
        .then(() => undefined)
        .catch(() => undefined));
    const ids = await test.step(`Прочитать узлы дерева мап [локатор=${data.treeNodeTitles}]`, () =>
      titles.evaluateAll((elements) => elements.map((element) => element.id)));
    return ids
      .map((id) => /^main_menu_(\d+)_title$/.exec(id)?.[1])
      .filter((id): id is string => id !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  /**
   * Закрывает вкладку ECU Editor получателя, если она открыта.
   */
  async closeConfigCaseEditor(): Promise<void> {
    const editor = this.configCaseEditor;
    this.configCaseEditor = undefined;
    if (!editor || editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [вкладка=${'ECU Editor'}]`, () => editor.close());
  }
}
