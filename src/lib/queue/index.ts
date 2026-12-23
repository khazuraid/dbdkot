import { Queue } from 'bullmq';
import Redis from 'ioredis';
import type { WaEventKind } from '../whatsapp';
import { QUEUE_NAMES, type QueueName, redisConnection } from './connection';

export const WA_WORKER_HEARTBEAT_KEY = 'wali-epi:worker:wa:heartbeat';
export const WA_WORKER_HEARTBEAT_TTL_SEC = 35;

/**
 * Producers used by the Next.js app. Lazily instantiated so `next build` (which
 * imports route modules) never needs a live Redis, exactly like getDb().
 */
const globalForQueues = globalThis as unknown as {
    queues?: Map<QueueName, Queue>;
    heartbeatRedis?: Redis;
};

function getHeartbeatRedis(): Redis | null {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return null;
    if (!globalForQueues.heartbeatRedis) {
        globalForQueues.heartbeatRedis = new Redis(url, {
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
            connectTimeout: 1_500,
            lazyConnect: true,
        });
        globalForQueues.heartbeatRedis.on('error', () => {
            // Suppress unhandled error events; callers handle fallback cleanly.
        });
    }
    return globalForQueues.heartbeatRedis;
}

/**
 * Checks whether the dedicated BullMQ WhatsApp worker process has updated its
 * Redis heartbeat within the last TTL window. Never throws.
 */
export async function isWaWorkerAlive(): Promise<boolean> {
    const client = getHeartbeatRedis();
    if (!client) return false;
    try {
        if (client.status === 'wait') {
            await client.connect();
        }
        const value = await Promise.race([
            client.get(WA_WORKER_HEARTBEAT_KEY),
            new Promise<null>((resolve) =>
                setTimeout(() => resolve(null), 1_500),
            ),
        ]);
        return Boolean(value);
    } catch {
        return false;
    }
}

export async function publishWaWorkerHeartbeat(): Promise<void> {
    const client = getHeartbeatRedis();
    if (!client) return;
    try {
        if (client.status === 'wait') {
            await client.connect();
        }
        await client.set(
            WA_WORKER_HEARTBEAT_KEY,
            String(Date.now()),
            'EX',
            WA_WORKER_HEARTBEAT_TTL_SEC,
        );
    } catch {
        // Non-fatal: worker continues processing jobs.
    }
}

export async function clearWaWorkerHeartbeat(): Promise<void> {
    const client = getHeartbeatRedis();
    if (!client) return;
    try {
        await client.del(WA_WORKER_HEARTBEAT_KEY);
        await client.quit();
    } catch {
        // Ignore shutdown errors.
    }
}

function registry(): Map<QueueName, Queue> {
    globalForQueues.queues ??= new Map();
    return globalForQueues.queues;
}

export function getQueue(name: QueueName): Queue {
    const queues = registry();
    let queue = queues.get(name);

    if (!queue) {
        queue = new Queue(name, {
            connection: redisConnection(),
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 5_000 },
                removeOnComplete: { age: 24 * 3600, count: 500 },
                removeOnFail: { age: 7 * 24 * 3600, count: 500 },
            },
        });
        queues.set(name, queue);
    }

    return queue;
}

export type AssignJob = { reportId: string };
/** Report id is absent on the nightly sweep, present on the per-report reminder. */
export type SlaJob = {
    reportId?: string;
    ghprReportId?: string;
    doseId?: string;
    phase?:
        | 'ASSIGN_WARNING_6H'
        | 'ASSIGN_BREACH_24H'
        | 'PE_WARNING_48H'
        | 'PE_WARNING_12H'
        | 'PE_BREACH_72H'
        | 'GHPR_SLA_24H'
        | 'GHPR_VAR_H1'
        | 'GHPR_VAR_DAY0'
        | 'GHPR_OBS_14D'
        | 'LEPTO_WEEKLY_REMINDER'
        | 'AI_RADAR_SWEEP';
};
export type WhatsAppDispatchJob = {
    recipientPhone: string;
    recipientRole?: string | null;
    recipientRoleProfile?: string | null;
    excludeRoleProfiles?: string[] | null;
    institutionId?: string | null;
    reportRSId?: string | null;
    ghprReportId?: string | null;
    paghbtbReportId?: string | null;
    leptoReportId?: string | null;
    eventKind: WaEventKind;
    alertSeverity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    alertCode?: string;
    message: string;
    bypassCooldown?: boolean;
    /** Normalized phones that already succeeded on an earlier retry attempt. */
    alreadySentPhones?: string[];
};
export type AiWebhookDispatchJob = {
    kind: 'AI_WEBHOOK';
    endpointId: string;
    event: 'ai_alert.created' | 'ai_alert.test';
    alertKey?: string | null;
    payload: Record<string, unknown>;
};
export type ClusterDetectorJob = { reportId: string };
export type FoggingSchedulerJob = {
    reportRSId: string;
    cycleNumber: 2;
    phase: 'H_MINUS_1' | 'DAY_0';
};
export type NotifyJob = {
    userId: string;
    title: string;
    message: string;
    type: string;
    entityType?: string;
    entityId?: string;
};
export type ExportJob = {
    kind: 'reports-rs' | 'reports-pe' | 'dashboard';
    requestedBy: string;
    /** Resolved from the session at enqueue time; the worker never re-derives it. */
    role: 'ADMIN' | 'DINKES' | 'PUSKESMAS' | 'RUMAH_SAKIT';
    institutionId: string | null;
    filters: Record<string, unknown>;
};

export async function enqueueAssign(reportId: string) {
    // Deterministic jobId: re-enqueuing the same report must not double-assign.
    return getQueue(QUEUE_NAMES.assign).add(
        'assign',
        { reportId } satisfies AssignJob,
        { jobId: `assign-${reportId}` },
    );
}

export async function enqueueSla(reportId: string) {
    // 18h warning (6h remaining before 24h deadline) + 24h breach escalation.
    await getQueue(QUEUE_NAMES.sla).add(
        'sla-assign-warning-6h',
        { reportId, phase: 'ASSIGN_WARNING_6H' } satisfies SlaJob,
        { delay: 18 * 3600 * 1000, jobId: `sla-warn-6h-${reportId}` },
    );
    return getQueue(QUEUE_NAMES.sla).add(
        'sla-reminder',
        { reportId, phase: 'ASSIGN_BREACH_24H' } satisfies SlaJob,
        { delay: 24 * 3600 * 1000, jobId: `sla-${reportId}` },
    );
}

export async function enqueuePeSla(reportId: string) {
    // 60h warning (12h remaining before the 72h PE deadline) + 72h breach.
    await getQueue(QUEUE_NAMES.sla).add(
        'sla-pe-warning-12h',
        { reportId, phase: 'PE_WARNING_12H' } satisfies SlaJob,
        { delay: 60 * 3600 * 1000, jobId: `sla-pe-warn-12h-${reportId}` },
    );
    return getQueue(QUEUE_NAMES.sla).add(
        'sla-pe-72h',
        { reportId, phase: 'PE_BREACH_72H' } satisfies SlaJob,
        { delay: 72 * 3600 * 1000, jobId: `sla-pe-${reportId}` },
    );
}

export async function enqueueWhatsAppDispatch(job: WhatsAppDispatchJob) {
    return getQueue(QUEUE_NAMES.whatsappDispatch).add('whatsapp-dispatch', job);
}

export async function enqueueClusterDetector(reportId: string) {
    return getQueue(QUEUE_NAMES.clusterDetector).add(
        'cluster-detector',
        { reportId } satisfies ClusterDetectorJob,
        { jobId: `cluster-${reportId}` },
    );
}

export async function enqueueFoggingReminders(
    reportRSId: string,
    scheduledCycle2Date: Date,
) {
    const now = Date.now();
    const day0Delay = Math.max(0, scheduledCycle2Date.getTime() - now);
    const hMinus1Delay = Math.max(
        0,
        scheduledCycle2Date.getTime() - 24 * 3600 * 1000 - now,
    );

    await getQueue(QUEUE_NAMES.foggingScheduler).add(
        'fogging-h-minus-1',
        {
            reportRSId,
            cycleNumber: 2,
            phase: 'H_MINUS_1',
        } satisfies FoggingSchedulerJob,
        { delay: hMinus1Delay, jobId: `fogging-c2-hm1-${reportRSId}` },
    );

    return getQueue(QUEUE_NAMES.foggingScheduler).add(
        'fogging-day-0',
        {
            reportRSId,
            cycleNumber: 2,
            phase: 'DAY_0',
        } satisfies FoggingSchedulerJob,
        { delay: day0Delay, jobId: `fogging-c2-d0-${reportRSId}` },
    );
}

export async function enqueueNotification(job: NotifyJob) {
    return getQueue(QUEUE_NAMES.notify).add('notify', job);
}

export async function enqueueExport(job: ExportJob) {
    return getQueue(QUEUE_NAMES.export).add('export', job);
}

export async function enqueueGhprSla(ghprReportId: string) {
    return getQueue(QUEUE_NAMES.sla).add(
        'ghpr-sla-24h',
        { ghprReportId, phase: 'GHPR_SLA_24H' } satisfies SlaJob,
        { delay: 24 * 3600 * 1000, jobId: `ghpr-sla-${ghprReportId}` },
    );
}

export async function enqueueGhprVarReminder(
    ghprReportId: string,
    doseId: string,
    scheduledDate: Date,
) {
    const now = Date.now();
    const day0Delay = Math.max(0, scheduledDate.getTime() - now);
    const h1Delay = Math.max(
        0,
        scheduledDate.getTime() - 24 * 3600 * 1000 - now,
    );

    if (scheduledDate.getTime() > now) {
        await getQueue(QUEUE_NAMES.sla).add(
            'ghpr-var-h1',
            { ghprReportId, doseId, phase: 'GHPR_VAR_H1' } satisfies SlaJob,
            { delay: h1Delay, jobId: `ghpr-var-h1-${doseId}` },
        );
        await getQueue(QUEUE_NAMES.sla).add(
            'ghpr-var-d0',
            { ghprReportId, doseId, phase: 'GHPR_VAR_DAY0' } satisfies SlaJob,
            { delay: day0Delay, jobId: `ghpr-var-d0-${doseId}` },
        );
    }
}

export async function enqueueGhprObservationReminder(
    ghprReportId: string,
    targetEndDate: Date,
) {
    const delay = Math.max(0, targetEndDate.getTime() - Date.now());
    return getQueue(QUEUE_NAMES.sla).add(
        'ghpr-obs-14d',
        { ghprReportId, phase: 'GHPR_OBS_14D' } satisfies SlaJob,
        { delay, jobId: `ghpr-obs-14d-${ghprReportId}` },
    );
}

export async function enqueueAiRadarSweep() {
    return getQueue(QUEUE_NAMES.sla).add(
        'ai-radar-sweep',
        { phase: 'AI_RADAR_SWEEP' } satisfies SlaJob,
        { jobId: `ai-radar-sweep-${Math.floor(Date.now() / 60_000)}` },
    );
}

export async function enqueueAiWebhookDispatch(
    job: Omit<AiWebhookDispatchJob, 'kind'>,
) {
    return getQueue(QUEUE_NAMES.notify).add('ai-webhook-dispatch', {
        kind: 'AI_WEBHOOK',
        ...job,
    } satisfies AiWebhookDispatchJob);
}
