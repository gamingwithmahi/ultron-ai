"use strict";

const os = require("node:os");

function calculateProcessCpuPercent(cpuUsage, elapsedMicros, coreCount = os.cpus().length) {
  const elapsed = Number(elapsedMicros);
  const cores = Math.max(1, Number(coreCount) || 1);
  if (!cpuUsage || !Number.isFinite(elapsed) || elapsed <= 0) return 0;
  const used = Math.max(0, Number(cpuUsage.user) || 0) + Math.max(0, Number(cpuUsage.system) || 0);
  return Math.min(100, Math.max(0, used / (elapsed * cores) * 100));
}

function buildHealthSnapshot({ processMemory, systemTotalMemory, systemFreeMemory, cpuPercent, uptimeSeconds, database, nodeVersion, now = new Date().toISOString() }) {
  const total = Math.max(0, Number(systemTotalMemory) || 0);
  const free = Math.min(total, Math.max(0, Number(systemFreeMemory) || 0));
  const rss = Math.max(0, Number(processMemory && processMemory.rss) || 0);
  const heapUsed = Math.max(0, Number(processMemory && processMemory.heapUsed) || 0);
  const heapTotal = Math.max(0, Number(processMemory && processMemory.heapTotal) || 0);
  return {
    checkedAt: now,
    uptimeSeconds: Math.max(0, Number(uptimeSeconds) || 0),
    process: { cpuPercent: Number(Math.min(100, Math.max(0, Number(cpuPercent) || 0)).toFixed(2)), nodeVersion: String(nodeVersion || process.version).slice(0, 32) },
    memory: {
      rssMb: Number((rss / 1048576).toFixed(2)),
      heapUsedMb: Number((heapUsed / 1048576).toFixed(2)),
      heapTotalMb: Number((heapTotal / 1048576).toFixed(2)),
      heapUsedPercent: heapTotal ? Number((heapUsed / heapTotal * 100).toFixed(2)) : 0,
      systemUsedPercent: total ? Number(((total - free) / total * 100).toFixed(2)) : 0
    },
    database: {
      status: ["connected", "local_json", "unavailable"].includes(database && database.status) ? database.status : "unknown",
      latencyMs: Number.isFinite(Number(database && database.latencyMs)) ? Number(Number(database.latencyMs).toFixed(2)) : null,
      durable: database && database.durable === true
    }
  };
}

module.exports = { calculateProcessCpuPercent, buildHealthSnapshot };
