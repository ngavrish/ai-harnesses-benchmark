import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_MAP_FAVORITES_STAR as data } from '../testdata/ecuMapFavoritesStar.w7.js';
import { ECU_MAP_INFO_UNITS as plotData } from '../testdata/ecuMapInfoUnits.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuMapInfoUnitsPage } from './EcuMapInfoUnitsPage.w7.js';

type MapFavoritesStarFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapFavoritesStarFixtures.w7.js').test>[2]
>[0];

/** Цвет в HSL: оттенок 0–360°, насыщенность и светлота 0–100%. */
type HslColor = { hue: number; saturation: number; lightness: number };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Переводит цвет из вида #RRGGBB в HSL.
 * @param hex Цвет #RRGGBB.
 * @returns Оттенок, насыщенность и светлота.
 */
function convertHexToHsl(hex: string): HslColor {
  const [red, green, blue] = [1, 3, 5].map(
    (start) => parseInt(hex.slice(start, start + 2), 16) / 255,
  );
  const r = red ?? 0;
  const g = green ?? 0;
  const b = blue ?? 0;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { hue: 0, saturation: 0, lightness: Math.round(lightness * 100) };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue = (hue * 60 + 360) % 360;
  return {
    hue: Math.round(hue),
    saturation: Math.round(saturation * 100),
    lightness: Math.round(lightness * 100),
  };
}

/**
 * ECU Editor чернового профиля: добавление мапы "Torque to Fuel Qty (EOM0)" в избранное — жёлтая звёздочка
 * рядом с именем мапы в дереве и мапа в разделе "Favorites"; подготовка и уборка кейса AA-900744-001.
 * Черновой профиль (копия "AAT-REAL pub 5") и выбор мапы — как в AA-900739-001.
 */
export class EcuMapFavoritesStarPage extends EcuMapInfoUnitsPage {
  /** Звезда избранного в заголовке мапы нажата этим прогоном. */
  private favoriteClicked = false;

  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент избранного ECU Editor по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getFavoritesElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Находит звёздочку рядом с именем мапы в дереве мап, только если она видна.
   * @returns Локатор видимой звёздочки.
   */
  get visibleTreeStar(): Locator {
    return this.getFavoritesElement('treeStar').filter({ visible: true });
  }

  /**
   * Находит пункт "Favorites" меню фильтра дерева мап.
   * @returns Локатор пункта.
   */
  get favoritesFilterItem(): Locator {
    return this.getFavoritesElement('filterItems').filter({
      hasText: formatExactText(data.favoritesFilter),
    });
  }

  /**
   * Находит мапу кейса в разделе "Favorites".
   * @returns Локатор имени мапы в избранном.
   */
  get favoriteMap(): Locator {
    return this.getFavoritesElement('favoriteMapNames').filter({
      hasText: formatExactText(data.map.name),
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, черновой профиль этого прогона открыт в ECU Editor, выбрана
   * мапа "Torque to Fuel Qty (EOM0)", она не в избранном.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.selectThreeDimensionalMap();
    await this.checkText(this.openedMapName, formatExactText(data.map.name));
    await this.waitForEditorElement(this.getFavoritesElement('headerStar'));
  }

  /**
   * Проверяет исходное состояние до шага 1: мапа не в избранном — звезда заголовка неактивна, звёздочки
   * рядом с именем в дереве нет; иначе проверка 1.1 прошла бы без действия.
   */
  async checkNotFavorite(): Promise<void> {
    await this.checkClass(this.getFavoritesElement('headerStar'), data.notFavoriteClass);
    await this.checkElementCount(this.visibleTreeStar, 0);
  }

  /**
   * Нажимает звезду избранного в заголовке открытой мапы и дожидается ответа стенда.
   * @param method Ожидаемый запрос: PUT — добавление, DELETE — исключение.
   * @returns Ответ стенда.
   */
  async toggleFavoriteStar(method: 'PUT' | 'DELETE'): Promise<Response> {
    const path = data.buildFavoritePath(this.caseDraftId);
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout: plotData.editorTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.getFavoritesElement('headerStar'));
    if (method === 'PUT') this.favoriteClicked = true;
    return test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => saved);
  }

  /**
   * Добавляет открытую мапу в избранное звездой в её заголовке; стенд сохраняет выбор сразу.
   */
  async addMapToFavorites(): Promise<void> {
    const response = await this.toggleFavoriteStar('PUT');
    await this.checkEqual(response.ok(), true, 'добавление мапы в избранное принято стендом');
  }

  /**
   * Открывает раздел "Favorites" через фильтр дерева мап. Только что открытый редактор обрабатывает
   * нажатия с задержкой, поэтому меню открывается повторно, только если пункт ещё не виден.
   */
  async openFavoritesSection(): Promise<void> {
    const section = this.getFavoritesElement('favoritesSection');
    const button = this.getFavoritesElement('filterButton');
    const item = this.favoritesFilterItem;
    await test.step(`Открыть раздел Favorites [пункт=${data.favoritesFilter}]`, () =>
      expect(async () => {
        if (!(await section.isVisible())) {
          if (!(await item.isVisible()))
            await button.click({ timeout: plotData.treeClickTimeoutMs });
          await item.click({ timeout: plotData.treeClickTimeoutMs });
        }
        await section.waitFor({ state: 'visible', timeout: plotData.treeClickTimeoutMs });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Читает цвет значка звёздочки дерева так, как его видит пользователь: картинка фона значка (уже
   * показанная страницей) рисуется на холсте, цвет — среднее непрозрачных точек.
   * @returns Цвет #RRGGBB.
   */
  async readTreeStarColor(): Promise<string> {
    const star = this.getFavoritesElement('treeStar').first();
    return test.step(`Прочитать цвет значка звёздочки [локатор=${star}]`, async () => {
      const color = await star.evaluate(async (element) => {
        const background = getComputedStyle(element).backgroundImage;
        const url = /url\(["']?([^"')]+)["']?\)/.exec(background)?.[1];
        if (!url) return '';
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(image.naturalWidth, 32);
        canvas.height = Math.max(image.naturalHeight, 32);
        const context = canvas.getContext('2d');
        if (!context) return '';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const sum = [0, 0, 0];
        let count = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if ((pixels[index + 3] ?? 0) < 250) continue;
          for (let channel = 0; channel < 3; channel += 1)
            sum[channel] = (sum[channel] ?? 0) + (pixels[index + channel] ?? 0);
          count += 1;
        }
        if (count === 0) return '';
        return `#${sum
          .map((value) =>
            Math.round(value / count)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')}`;
      });
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Цвет значка не определён: ${color}`);
      return color.toUpperCase();
    });
  }

  /**
   * Проверяет пункт 1.1 отдельными проверками: звёздочка рядом с именем мапы в дереве видна, её значок
   * жёлтого цвета.
   * @param expected Пункт Expected results.
   */
  async checkTreeStar(expected: string): Promise<void> {
    await this.checkVisibility(this.visibleTreeStar.first(), expected);
    await this.checkElementCount(this.visibleTreeStar, 1, expected);
    const color = await this.readTreeStarColor();
    const { hue, saturation } = convertHexToHsl(color);
    const { minHue, maxHue, minSaturation } = data.yellow;
    await this.checkEqual(
      hue >= minHue && hue <= maxHue && saturation >= minSaturation,
      true,
      `цвет звёздочки ${color} жёлтый (оттенок ${hue}° в ${minHue}–${maxHue}°, насыщенность ${saturation}% ≥ ${minSaturation}%)`,
      expected,
    );
  }

  /**
   * Проверяет пункт 2.1 отдельными проверками: раздел "Favorites" открыт, в нём видна мапа кейса.
   * @param expected Пункт Expected results.
   */
  async checkFavoriteMap(expected: string): Promise<void> {
    await this.checkVisibility(this.getFavoritesElement('favoritesSection'), expected);
    await this.checkVisibility(this.favoriteMap, expected);
    await this.checkElementCount(this.favoriteMap, 1, expected);
  }

  /**
   * Исключает мапу из избранного (Cleanup кейса), если её добавил этот прогон и звезда заголовка активна.
   */
  async removeMapFromFavorites(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor || editor.isClosed() || !this.favoriteClicked) return;
    const star = this.getFavoritesElement('headerStar');
    const classes = (await star.getAttribute('class')) ?? '';
    if (!data.notFavoriteClass.test(classes)) {
      const response = await this.toggleFavoriteStar('DELETE');
      await this.checkEqual(response.ok(), true, 'исключение мапы из избранного принято стендом');
    }
    await this.checkClass(star, data.notFavoriteClass);
    this.favoriteClicked = false;
  }

  /**
   * Выполняет Cleanup: мапа исключается из избранного, затем ECU Editor закрывается и черновой профиль
   * этого прогона удаляется; ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.removeMapFromFavorites(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900744-001: в ECU Editor чернового профиля мапа "Torque to Fuel Qty (EOM0)" добавляется в
   * избранное — рядом с её именем в дереве жёлтая звёздочка; в разделе "Favorites" есть эта мапа.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapFavoritesStar({
    mapFavoritesStarPage: page,
    expectedResult,
  }: MapFavoritesStarFixtures): Promise<void> {
    await page.checkNotFavorite();

    // Шаг 1: добавить мапу "Torque to Fuel Qty (EOM0)" в избранное.
    await page.addMapToFavorites();

    // 1.1 — рядом с именем мапы в дереве мап отображается жёлтая звёздочка.
    await page.checkTreeStar(data.expected.treeStar);

    // Шаг 2: открыть раздел "Favorites".
    await page.openFavoritesSection();

    // 2.1 — мапа доступна в разделе "Favorites".
    // expectedResult — текст пункта 2.1 из uiExpectedResults.json.
    await page.checkFavoriteMap(expectedResult);
  }
}
