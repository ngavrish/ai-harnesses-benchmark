import { z } from 'zod';

// The endpoint's actual business contract belongs to the deployed environment.
// Require it instead of treating every parsed object as a successful smoke test.
const expectedResponse = z
  .record(z.string(), z.unknown())
  .refine((value) => Object.keys(value).length > 0, 'Задайте непустой ожидаемый ответ API');
/**
 * Разбирает обязательный непустой JSON с ожидаемыми полями ответа API для сквозного сценария.
 * @param env — Переменные окружения, включая UMBRELLA_API_EXPECTED_JSON.
 * @returns Ожидаемые поля ответа; некорректное или пустое значение вызывает ошибку.
 */
export function loadUmbrellaExpectation(env: NodeJS.ProcessEnv = process.env) {
  if (!env.UMBRELLA_API_EXPECTED_JSON)
    throw new Error('Задайте UMBRELLA_API_EXPECTED_JSON для проверки ответа сквозного сценария');
  return expectedResponse.parse(JSON.parse(env.UMBRELLA_API_EXPECTED_JSON));
}
