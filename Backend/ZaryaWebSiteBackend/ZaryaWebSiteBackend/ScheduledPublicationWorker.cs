// Модуль ScheduledPublicationWorker.cs — периодический выпуск запланированных материалов.
namespace ZaryaWebSite.WebApi;

// Класс ScheduledPublicationWorker — периодический выпуск запланированных материалов.
// Зависимости: scopeFactory — создание области зависимостей; logger — запись диагностических событий.
public sealed class ScheduledPublicationWorker(IServiceScopeFactory scopeFactory, ILogger<ScheduledPublicationWorker> logger) : BackgroundService
{
    // ExecuteAsync — выполняет цикл проверки расписания до остановки службы.
    // Вход: stoppingToken — сигнал остановки службы.
    // Результат: задача без возвращаемого значения.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var store = scope.ServiceProvider.GetRequiredService<SqlWebsiteFeatures>();
                await store.ProcessScheduledPublicationsAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception error) { logger.LogError(error, "Scheduled publication polling failed."); }
            try { await timer.WaitForNextTickAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
