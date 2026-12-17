using Microsoft.Data.Sqlite;
using PlantAX.EdgeCollector.Collection;

namespace PlantAX.EdgeCollector.Buffering;

public sealed class StoreAndForwardBuffer : IDisposable
{
    private readonly SqliteConnection connection;
    private readonly TimeProvider timeProvider;
    private readonly TimeSpan maxAge;
    private readonly long maxRows;
    private readonly Lock gate = new();
    private long rowCount;
    private long batchCount;

    public StoreAndForwardBuffer(string databasePath, TimeSpan maxAge, long maxRows, TimeProvider timeProvider)
    {
        var directory = Path.GetDirectoryName(Path.GetFullPath(databasePath));
        if (!string.IsNullOrEmpty(directory))
        {
            Directory.CreateDirectory(directory);
        }
        this.maxAge = maxAge;
        this.maxRows = maxRows;
        this.timeProvider = timeProvider;
        connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Pooling = false,
        }.ToString());
        connection.Open();
        Execute("""
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            CREATE TABLE IF NOT EXISTS buffered_batch (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                sim_clock_h REAL NULL,
                metric_count INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS buffered_metric (
                batch_id INTEGER NOT NULL,
                tag TEXT NOT NULL,
                ts INTEGER NOT NULL,
                value REAL NULL,
                quality TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS ix_buffered_metric_batch ON buffered_metric(batch_id);
            CREATE INDEX IF NOT EXISTS ix_buffered_batch_ts ON buffered_batch(ts);
            """);
        RefreshCounts();
    }

    public long RowCount
    {
        get { lock (gate) { return rowCount; } }
    }

    public long BatchCount
    {
        get { lock (gate) { return batchCount; } }
    }

    public bool IsEmpty => BatchCount == 0;

    public void Append(MetricBatch batch)
    {
        if (batch.Metrics.Count == 0)
        {
            return;
        }
        lock (gate)
        {
            using var transaction = connection.BeginTransaction();
            using (var insertBatch = connection.CreateCommand())
            {
                insertBatch.Transaction = transaction;
                insertBatch.CommandText = "INSERT INTO buffered_batch (ts, sim_clock_h, metric_count) VALUES ($ts, $clock, $count); SELECT last_insert_rowid();";
                insertBatch.Parameters.AddWithValue("$ts", batch.TimestampMs);
                insertBatch.Parameters.AddWithValue("$clock", (object?)batch.SimClockH ?? DBNull.Value);
                insertBatch.Parameters.AddWithValue("$count", batch.Metrics.Count);
                var batchId = (long)insertBatch.ExecuteScalar()!;

                using var insertMetric = connection.CreateCommand();
                insertMetric.Transaction = transaction;
                insertMetric.CommandText = "INSERT INTO buffered_metric (batch_id, tag, ts, value, quality) VALUES ($batch, $tag, $ts, $value, $quality)";
                var batchParameter = insertMetric.Parameters.Add("$batch", SqliteType.Integer);
                var tagParameter = insertMetric.Parameters.Add("$tag", SqliteType.Text);
                var tsParameter = insertMetric.Parameters.Add("$ts", SqliteType.Integer);
                var valueParameter = insertMetric.Parameters.Add("$value", SqliteType.Real);
                var qualityParameter = insertMetric.Parameters.Add("$quality", SqliteType.Text);
                batchParameter.Value = batchId;
                foreach (var metric in batch.Metrics)
                {
                    tagParameter.Value = metric.Tag;
                    tsParameter.Value = metric.TimestampMs;
                    valueParameter.Value = double.IsFinite(metric.Value) ? metric.Value : DBNull.Value;
                    qualityParameter.Value = metric.Quality;
                    insertMetric.ExecuteNonQuery();
                }
            }
            transaction.Commit();
            rowCount += batch.Metrics.Count;
            batchCount++;
            EnforceLimitsLocked();
        }
    }

    public IReadOnlyList<BufferedBatch> PeekOldest(int maxBatches)
    {
        lock (gate)
        {
            EnforceLimitsLocked();
            var batches = new List<BufferedBatch>();
            using (var selectBatches = connection.CreateCommand())
            {
                selectBatches.CommandText = "SELECT id, ts, sim_clock_h FROM buffered_batch ORDER BY ts, id LIMIT $limit";
                selectBatches.Parameters.AddWithValue("$limit", maxBatches);
                using var reader = selectBatches.ExecuteReader();
                while (reader.Read())
                {
                    batches.Add(new BufferedBatch(reader.GetInt64(0), new MetricBatch(reader.GetInt64(1), reader.IsDBNull(2) ? null : reader.GetDouble(2), [])));
                }
            }
            if (batches.Count == 0)
            {
                return batches;
            }
            var metricsByBatch = batches.ToDictionary(batch => batch.Id, _ => new List<TagValue>());
            using (var selectMetrics = connection.CreateCommand())
            {
                selectMetrics.CommandText = $"SELECT batch_id, tag, ts, value, quality FROM buffered_metric WHERE batch_id IN ({string.Join(',', metricsByBatch.Keys)}) ORDER BY batch_id, rowid";
                using var reader = selectMetrics.ExecuteReader();
                while (reader.Read())
                {
                    metricsByBatch[reader.GetInt64(0)].Add(new TagValue(
                        reader.GetString(1),
                        reader.IsDBNull(3) ? double.NaN : reader.GetDouble(3),
                        reader.GetInt64(2),
                        reader.GetString(4)));
                }
            }
            return batches
                .Select(batch => batch with { Batch = batch.Batch with { Metrics = metricsByBatch[batch.Id] } })
                .ToList();
        }
    }

    public void Remove(IEnumerable<long> batchIds)
    {
        var ids = batchIds.ToList();
        if (ids.Count == 0)
        {
            return;
        }
        lock (gate)
        {
            var idList = string.Join(',', ids);
            using var transaction = connection.BeginTransaction();
            Execute($"DELETE FROM buffered_metric WHERE batch_id IN ({idList}); DELETE FROM buffered_batch WHERE id IN ({idList});", transaction);
            transaction.Commit();
            RefreshCounts();
        }
    }

    public void Dispose()
    {
        lock (gate)
        {
            connection.Dispose();
        }
    }

    private void EnforceLimitsLocked()
    {
        var cutoff = timeProvider.GetUtcNow().Subtract(maxAge).ToUnixTimeMilliseconds();
        var removed = false;
        if (batchCount > 0 && OldestTimestampLocked() < cutoff)
        {
            using var transaction = connection.BeginTransaction();
            using (var delete = connection.CreateCommand())
            {
                delete.Transaction = transaction;
                delete.CommandText = "DELETE FROM buffered_metric WHERE batch_id IN (SELECT id FROM buffered_batch WHERE ts < $cutoff); DELETE FROM buffered_batch WHERE ts < $cutoff;";
                delete.Parameters.AddWithValue("$cutoff", cutoff);
                delete.ExecuteNonQuery();
            }
            transaction.Commit();
            removed = true;
        }
        if (removed)
        {
            RefreshCounts();
        }
        while (rowCount > maxRows && batchCount > 0)
        {
            var excess = rowCount - maxRows;
            using var transaction = connection.BeginTransaction();
            using (var delete = connection.CreateCommand())
            {
                delete.Transaction = transaction;
                delete.CommandText = """
                    CREATE TEMP TABLE IF NOT EXISTS evicted_batch (id INTEGER PRIMARY KEY);
                    DELETE FROM evicted_batch;
                    INSERT INTO evicted_batch (id)
                        SELECT id FROM (
                            SELECT id, metric_count, SUM(metric_count) OVER (ORDER BY ts, id) AS running
                            FROM buffered_batch
                        ) WHERE running - metric_count < $excess;
                    DELETE FROM buffered_metric WHERE batch_id IN (SELECT id FROM evicted_batch);
                    DELETE FROM buffered_batch WHERE id IN (SELECT id FROM evicted_batch);
                    """;
                delete.Parameters.AddWithValue("$excess", excess);
                delete.ExecuteNonQuery();
            }
            transaction.Commit();
            RefreshCounts();
        }
    }

    private long OldestTimestampLocked()
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT MIN(ts) FROM buffered_batch";
        var result = command.ExecuteScalar();
        return result is long oldest ? oldest : long.MaxValue;
    }

    private void RefreshCounts()
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*), COALESCE(SUM(metric_count), 0) FROM buffered_batch";
        using var reader = command.ExecuteReader();
        reader.Read();
        batchCount = reader.GetInt64(0);
        rowCount = reader.GetInt64(1);
    }

    private void Execute(string sql, SqliteTransaction? transaction = null)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    public sealed record BufferedBatch(long Id, MetricBatch Batch);
}
