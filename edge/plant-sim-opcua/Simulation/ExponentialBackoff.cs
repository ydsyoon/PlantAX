namespace PlantAX.PlantSimOpcUa.Simulation;

public sealed class ExponentialBackoff(TimeSpan initialDelay, TimeSpan maxDelay)
{
    private int attempt;

    public TimeSpan NextDelay()
    {
        var factor = Math.Pow(2, Math.Min(attempt, 16));
        attempt++;
        var delay = TimeSpan.FromMilliseconds(initialDelay.TotalMilliseconds * factor);
        return delay > maxDelay ? maxDelay : delay;
    }

    public void Reset() => attempt = 0;
}
