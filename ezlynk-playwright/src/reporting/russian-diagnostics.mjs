import { readFileSync } from 'node:fs';
const messages = JSON.parse(readFileSync(new URL('./ru-messages.json', import.meta.url), 'utf8'));
/**
 * Переводит известные фрагменты диагностических сообщений по словарю и шаблонам.
 * @param text — Сообщение либо значение другого типа, которое нужно оставить без изменений.
 * @returns Локализованный текст или исходное нестроковое значение.
 */
export function localizeDiagnostic(text) {
  if (typeof text !== 'string') return text;
  for (const [source, target] of Object.entries(messages).sort((a, b) => b[0].length - a[0].length))
    text = text.split(source).join(target);
  return text
    .replace(/\bExpected:/g, 'Ожидалось:')
    .replace(/\bReceived:/g, 'Получено:')
    .replace(/^Error:/gm, 'Ошибка:')
    .replace(/Test timeout of (\d+)ms exceeded/g, 'Превышено время выполнения теста: $1 мс')
    .replace(/while setting up "([^"]+)"/g, 'при подготовке фикстуры «$1»');
}
/**
 * Рекурсивно переводит сообщения ошибок, названия вложений и шагов в изменяемом результате Allure.
 * @param node — Узел результата, шага или фикстуры.
 * @returns Тот же узел с локализованной диагностикой.
 */
export function localizeResultDiagnostics(node) {
  if (node.statusDetails) {
    node.statusDetails.message = localizeDiagnostic(node.statusDetails.message);
    node.statusDetails.trace = localizeDiagnostic(node.statusDetails.trace);
    // File paths, stack frames, received values and test status remain unchanged.
  }
  for (const attachment of node.attachments || [])
    attachment.name = localizeDiagnostic(attachment.name);
  for (const key of ['steps', 'befores', 'afters']) {
    for (const child of node[key] || []) {
      child.name = localizeDiagnostic(child.name);
      localizeResultDiagnostics(child);
    }
  }
  return node;
}
