using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

public class JsonProvider(string newsFilePath, string updatesFilePath) : IStorageProvider
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        TypeInfoResolver = new DefaultJsonTypeInfoResolver
        {
            Modifiers =
            {
                type =>
                {
                    if (type.Type == typeof(News) || type.Type == typeof(Update))
                    {
                        type.Properties.First(property => property.Name == "Id").CustomConverter = new PublicationIdConverter();
                    }
                }
            }
        },
        Converters = { new PublicationDateConverter() }
    };

    public async Task<News?> GetNewsByIdAsync(string id)
    {
        var news = await ReadAsync<News>(newsFilePath);
        var now = DateTimeOffset.UtcNow;
        return news.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
    }

    public async Task<IReadOnlyCollection<News>> GetNewsAsync(int page, int pageSize)
    {
        var news = await ReadAsync<News>(newsFilePath);
        var now = DateTimeOffset.UtcNow;
        return news
            .Where(item => IsVisible(item.IsPublished, item.PublishedAt, now))
            .OrderByDescending(item => item.PublishedAt)
            .ThenBy(item => item.Id, StringComparer.Ordinal)
            .Skip(PageOffset(page, pageSize))
            .Take(pageSize)
            .ToArray();
    }

    public async Task<Update?> GetUpdateByIdAsync(string id)
    {
        var updates = await ReadAsync<Update>(updatesFilePath);
        var now = DateTimeOffset.UtcNow;
        return updates.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
    }

    public async Task<UpdatesPage> GetUpdatesAsync(int page, int pageSize)
    {
        var updates = await ReadAsync<Update>(updatesFilePath);
        var now = DateTimeOffset.UtcNow;
        var items = updates
            .Where(item => IsVisible(item.IsPublished, item.PublishedAt, now))
            .OrderByDescending(item => item.PublishedAt)
            .ThenBy(item => item.Id, StringComparer.Ordinal)
            .Skip(PageOffset(page, pageSize))
            .Take(pageSize + 1)
            .ToArray();

        return items.Length > pageSize
            ? new UpdatesPage(items[..pageSize], page + 1)
            : new UpdatesPage(items, null);
    }

    private static bool IsVisible(bool isPublished, DateTimeOffset? publishedAt, DateTimeOffset now)
    {
        return isPublished && publishedAt <= now;
    }

    private static int PageOffset(int page, int pageSize)
    {
        return (int)Math.Min((page - 1L) * pageSize, int.MaxValue);
    }

    private static async Task<List<T>> ReadAsync<T>(string filePath)
    {
        var options = new FileStreamOptions
        {
            Mode = FileMode.Open,
            Access = FileAccess.Read,
            Share = FileShare.Read,
            BufferSize = 4096,
            Options = FileOptions.Asynchronous
        };

        await using var stream = new FileStream(filePath, options);
        return await JsonSerializer.DeserializeAsync<List<T>>(stream, SerializerOptions) ?? [];
    }

    private sealed class PublicationIdConverter : JsonConverter<string>
    {
        public override string Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            if (reader.TokenType == JsonTokenType.Number && reader.TryGetInt32(out var id))
            {
                return id.ToString(CultureInfo.InvariantCulture);
            }

            return reader.TokenType == JsonTokenType.String && reader.GetString() is { Length: >= 1 and <= 128 } text
                ? text
                : throw new JsonException("Invalid publication ID.");
        }

        public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options)
        {
            writer.WriteStringValue(value);
        }
    }

    private sealed class PublicationDateConverter : JsonConverter<DateTimeOffset>
    {
        public override DateTimeOffset Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            if (reader.TokenType == JsonTokenType.String &&
                DateTimeOffset.TryParse(reader.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
            {
                return date;
            }

            throw new JsonException("Invalid publication date.");
        }

        public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options)
        {
            writer.WriteStringValue(value.UtcDateTime);
        }
    }
}
