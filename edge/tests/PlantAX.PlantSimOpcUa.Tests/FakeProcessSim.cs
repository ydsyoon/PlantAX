using System.Net;
using Grpc.Core;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using PlantAX.Sim.V1;

namespace PlantAX.PlantSimOpcUa.Tests;

public sealed class FakeProcessSim : IAsyncDisposable
{
    public static readonly IReadOnlyList<TagMeta> DefaultTags =
    [
        new() { Name = "C-101.TOP_TEMP", Unit = "°C", Equipment = "C-101", Description = "상압탑 탑정 온도", Uom = "°C", Lo = 118, Hi = 124 },
        new() { Name = "H-101.O2", Unit = "%", Equipment = "H-101", Description = "배가스 O2", Uom = "%" },
        new() { Name = "P-101.VIB", Unit = "mm/s", Equipment = "P-101", Description = "베어링 진동 RMS", Uom = "mm/s", Lo = 1.8, Hi = 2.3 },
    ];

    private readonly WebApplication app;
    private CancellationTokenSource streamCancellation = new();

    private FakeProcessSim(WebApplication app)
    {
        this.app = app;
    }

    public FakePlantSimState State { get; private set; } = null!;

    public string Address { get; private set; } = string.Empty;

    public static async Task<FakeProcessSim> StartAsync()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.ConfigureKestrel(kestrel => kestrel.Listen(IPAddress.Loopback, 0, listen => listen.Protocols = HttpProtocols.Http2));
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Services.AddGrpc();
        builder.Services.AddSingleton<FakePlantSimState>();
        var app = builder.Build();
        var fake = new FakeProcessSim(app);
        fake.State = app.Services.GetRequiredService<FakePlantSimState>();
        fake.State.Owner = fake;
        app.MapGrpcService<FakePlantSimService>();
        await app.StartAsync();
        fake.Address = app.Urls.First().Replace("http://", string.Empty, StringComparison.Ordinal);
        return fake;
    }

    public CancellationToken StreamToken => streamCancellation.Token;

    public void DropStreams()
    {
        var previous = streamCancellation;
        streamCancellation = new CancellationTokenSource();
        previous.Cancel();
    }

    public async ValueTask DisposeAsync()
    {
        streamCancellation.Cancel();
        await app.StopAsync();
        await app.DisposeAsync();
    }
}

public sealed class FakePlantSimState
{
    private long tick;

    public FakeProcessSim? Owner { get; set; }

    public volatile bool RejectStreams;

    public int MetaCalls;

    public int StreamCalls;

    public int FailMetaCallsBeforeSuccess;

    public TagSnapshot NextSnapshot()
    {
        var current = Interlocked.Increment(ref tick);
        var snapshot = new TagSnapshot
        {
            Ts = 1_765_000_000_000 + current * 1000,
            SimTimeMs = current * 60_000,
            SimClockH = current / 60.0,
        };
        snapshot.Values.Add("C-101.TOP_TEMP", 121 + current * 0.01);
        snapshot.Values.Add("H-101.O2", 4.0);
        snapshot.Values.Add("P-101.VIB", 2.0 + current * 0.001);
        return snapshot;
    }
}

public sealed class FakePlantSimService(FakePlantSimState state) : PlantSim.PlantSimBase
{
    public override Task<TagMetaList> GetTagMeta(TagMetaRequest request, ServerCallContext context)
    {
        var call = Interlocked.Increment(ref state.MetaCalls);
        if (call <= state.FailMetaCallsBeforeSuccess)
        {
            throw new RpcException(new Status(StatusCode.Unavailable, "warming up"));
        }
        var list = new TagMetaList();
        list.Tags.AddRange(FakeProcessSim.DefaultTags);
        return Task.FromResult(list);
    }

    public override async Task StreamTags(StreamTagsRequest request, IServerStreamWriter<TagSnapshot> responseStream, ServerCallContext context)
    {
        Interlocked.Increment(ref state.StreamCalls);
        if (state.RejectStreams)
        {
            throw new RpcException(new Status(StatusCode.Unavailable, "sim down"));
        }
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(context.CancellationToken, state.Owner!.StreamToken);
        try
        {
            while (!linked.IsCancellationRequested)
            {
                await responseStream.WriteAsync(state.NextSnapshot(), linked.Token);
                await Task.Delay(100, linked.Token);
            }
        }
        catch (OperationCanceledException) when (!context.CancellationToken.IsCancellationRequested)
        {
            throw new RpcException(new Status(StatusCode.Unavailable, "stream dropped"));
        }
    }
}
