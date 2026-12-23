// Модуль PublicationJson.cs — разбор текущего и прежнего форматов публикаций.
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

// Класс PublicationJson — разбор текущего и прежнего форматов публикаций.
public static class PublicationJson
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

    // ReadAsync — читает значение из источника.
    // Вход: filePath — путь к файлу.
    // Результат: List<T>.
    public static async Task<List<T>> ReadAsync<T>(string filePath)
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

    // Класс PublicationIdConverter — представление данных публикацию Id Converter.
    private sealed class PublicationIdConverter : JsonConverter<string>
    {
        // Read — читает значение из источника.
        // Вход: reader — источник чтения; typeToConvert — Type To Convert; options — настройки обработки.
        // Результат: string.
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

        // Write — записывает значение в выходной поток.
        // Вход: writer — приёмник записи; value — проверяемое значение; options — настройки обработки.
        // Результат: значение не возвращается.
        public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options)
        {
            writer.WriteStringValue(value);
        }
    }

    // Класс PublicationDateConverter — представление данных публикацию Date Converter.
    private sealed class PublicationDateConverter : JsonConverter<DateTimeOffset>
    {
        // Read — читает значение из источника.
        // Вход: reader — источник чтения; typeToConvert — Type To Convert; options — настройки обработки.
        // Результат: DateTimeOffset.
        public override DateTimeOffset Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            if (reader.TokenType == JsonTokenType.String &&
                DateTimeOffset.TryParse(reader.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
            {
                return date;
            }

            throw new JsonException("Invalid publication date.");
        }

        // Write — записывает значение в выходной поток.
        // Вход: writer — приёмник записи; value — проверяемое значение; options — настройки обработки.
        // Результат: значение не возвращается.
        public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options)
        {
            writer.WriteStringValue(value.UtcDateTime);
        }
    }
}
