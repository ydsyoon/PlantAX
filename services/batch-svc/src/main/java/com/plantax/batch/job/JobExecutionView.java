package com.plantax.batch.job;

import java.time.Instant;
import java.util.Map;

public record JobExecutionView(
        long executionId,
        String jobName,
        String status,
        String exitCode,
        String exitMessage,
        Instant createTime,
        Instant startTime,
        Instant endTime,
        Long durationMs,
        long readCount,
        long writeCount,
        Map<String, String> parameters) {

    JobExecutionView withParameters(Map<String, String> values) {
        return new JobExecutionView(executionId, jobName, status, exitCode, exitMessage, createTime, startTime, endTime, durationMs, readCount,
                writeCount, Map.copyOf(values));
    }
}
