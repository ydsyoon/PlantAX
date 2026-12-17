namespace PlantAX.EdgeCollector.Sparkplug;

public sealed class SequenceCounter
{
    private int next;

    public int Next()
    {
        while (true)
        {
            var current = Volatile.Read(ref next);
            var following = (current + 1) % 256;
            if (Interlocked.CompareExchange(ref next, following, current) == current)
            {
                return current;
            }
        }
    }

    public void Reset() => Interlocked.Exchange(ref next, 0);

    public int Peek() => Volatile.Read(ref next);
}
