const runningJobs = new Set<string>();

export async function withCronAdvisoryLock<T>(
  jobName: 'sync-locations' | 'process-messages',
  operation: () => Promise<T>,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  if (runningJobs.has(jobName)) return { acquired: false };
  runningJobs.add(jobName);

  try {
    return { acquired: true, value: await operation() };
  } finally {
    runningJobs.delete(jobName);
  }
}
