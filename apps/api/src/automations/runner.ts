import type { Prisma } from '@prisma/client';
import { AUTOMATIONS, type AutomationKey } from '@entours/shared';
import { prisma } from '../db';
import { config } from '../config';
import { logger } from '../lib/logger';
import { RULES, effectiveParams, type RuleResult } from './rules';

/**
 * Candado con vencimiento en la base de datos: evita que dos instancias de la API (o un clic
 * en "Ejecutar ahora" durante una ejecución programada) corran a la vez. Si un proceso muere,
 * el candado caduca a los 30 minutos. (Un advisory lock de sesión no sirve con el pool de Prisma.)
 */
const LOCK_KEY = '__runner_lock';
async function acquire() {
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO automation_marks (key, "ruleKey", "createdAt") VALUES (${LOCK_KEY}, 'lock', now())
    ON CONFLICT (key) DO UPDATE SET "createdAt" = now() WHERE automation_marks."createdAt" < now() - interval '30 minutes'
    RETURNING key`;
  return rows.length > 0;
}
const release = () => prisma.automationMark.deleteMany({ where: { key: LOCK_KEY } });

export async function runAutomations(trigger: 'schedule' | 'manual', opts: { only?: AutomationKey; userId?: string; now?: Date } = {}) {
  if (!(await acquire())) return { skipped: 'Ya hay una ejecución en curso.' } as const;
  const run = await prisma.automationRun.create({ data: { trigger, userId: opts.userId ?? null } });
  const summary: Partial<Record<AutomationKey, RuleResult | { error: string } | { disabled: true }>> = {};
  try {
    const stored = new Map((await prisma.automationRule.findMany()).map((r) => [r.key, r]));
    const keys = (opts.only ? [opts.only] : Object.keys(AUTOMATIONS)) as AutomationKey[];
    for (const key of keys) {
      const cfg = stored.get(key);
      const enabled = cfg ? cfg.enabled : AUTOMATIONS[key].defaultEnabled;
      if (!enabled && !opts.only) { summary[key] = { disabled: true }; continue; }
      try {
        summary[key] = await RULES[key](effectiveParams(key, cfg?.params), opts.now ?? new Date());
        await prisma.automationRule.upsert({ where: { key }, update: { lastRunAt: new Date() }, create: { key, enabled: AUTOMATIONS[key].defaultEnabled, lastRunAt: new Date() } });
      } catch (e) {
        // Una regla que falla no detiene a las demás.
        logger.error({ err: e, key }, 'Automatización fallida');
        summary[key] = { error: e instanceof Error ? e.message.slice(0, 300) : 'Error' };
      }
    }
    await prisma.automationRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), summary: summary as Prisma.InputJsonValue } });
    return { runId: run.id, summary };
  } catch (e) {
    await prisma.automationRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), error: e instanceof Error ? e.message.slice(0, 300) : 'Error' } });
    throw e;
  } finally {
    await release();
  }
}

/** Programador simple dentro del proceso de la API. Apagado en pruebas. */
export function startScheduler() {
  if (!config.AUTOMATIONS_ENABLED || config.isTest) return () => undefined;
  const ms = config.AUTOMATIONS_INTERVAL_MIN * 60_000;
  const tick = () => runAutomations('schedule').catch((e) => logger.error({ err: e }, 'Error en el programador de automatizaciones'));
  const first = setTimeout(tick, 30_000);
  const timer = setInterval(tick, ms);
  logger.info(`Automatizaciones activas cada ${config.AUTOMATIONS_INTERVAL_MIN} min`);
  return () => { clearTimeout(first); clearInterval(timer); };
}
