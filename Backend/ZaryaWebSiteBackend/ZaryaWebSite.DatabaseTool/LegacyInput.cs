// Модуль LegacyInput.cs — подготовка файлов, ссылок и контрольных сумм для импорта.
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.Domain;

// Запись LegacyInput — данные для обмена (LegacyInput).
// Поля: Json, NewsCount, UpdatesCount, AssetCount.
internal sealed record LegacyInput(string Json, int NewsCount, int UpdatesCount, int AssetCount)
{
    // LoadAsync — загружает данные для текущего представления.
    // Вход: storage — Storage.
    // Результат: LegacyInput.
    internal static async Task<LegacyInput> LoadAsync(string storage)
    {
        var news = await PublicationJson.ReadAsync<News>(Path.Combine(storage, "news.json"));
        var updates = await PublicationJson.ReadAsync<Update>(Path.Combine(storage, "updates.json"));
        var assets = new Dictionary<string, Asset>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(Path.Combine(storage, "Images")).Order(StringComparer.Ordinal))
        {
            var asset = await ReadAssetAsync(file);
            if (!assets.TryAdd(asset.Id, asset))
                throw new InvalidOperationException($"Duplicate image ID: {asset.Id}.");
        }
        if (!assets.ContainsKey("news-default"))
            throw new InvalidOperationException("The news-default fallback image is missing.");

        var entries = news.Select(item =>
        {
            var body = NonBlank(item.BodyMarkdown) ?? item.Summary;
            var cover = ResolveCover(assets, item.Id, item.CoverImageId);
            return new Publication("news", ValidateId(item.Id), item.Title, item.Summary, cover,
                Date(item.PublishedAt), Date(item.EditedAt), item.IsPublished && item.PublishedAt is not null,
                item.CommentsEnabled, body, cover is null ? null : NonBlank(item.CoverAlt),
                cover is null ? null : NonBlank(item.CoverCaption), null, null, null, FindImages(assets, item.Id, body));
        }).Concat(updates.Select(item =>
        {
            var sections = new UpdateSections(NonBlank(item.Sections?.NewFeatures), NonBlank(item.Sections?.Changes),
                NonBlank(item.Sections?.Fixes), NonBlank(item.Sections?.Balance));
            if (sections is (null, null, null, null))
                sections = sections with { Changes = item.Summary };

            return new Publication("update", ValidateId(item.Id), item.Title, item.Summary,
                ResolveCover(assets, item.Id, item.CoverImageId), Date(item.PublishedAt), Date(item.EditedAt),
                item.IsPublished && item.PublishedAt is not null, item.CommentsEnabled, null, null, null,
                NonBlank(item.Version) ?? "Version unspecified", item.ReleaseDate, sections, []);
        })).ToArray();

        var duplicate = entries.GroupBy(entry => (entry.Kind, entry.Id)).FirstOrDefault(group => group.Count() > 1);
        if (duplicate is not null)
            throw new InvalidOperationException($"Duplicate {duplicate.Key.Kind} ID: {duplicate.Key.Id}.");

        var json = JsonSerializer.Serialize(new
        {
            Assets = assets.Values,
            Publications = entries.Select(entry => new
            {
                Data = entry,
                Digest = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(entry))),
                Revision = RevisionFields(entry)
            })
        });
        return new LegacyInput(json, news.Count, updates.Count, assets.Count);
    }

    // ReadAssetAsync — считывает медиафайл.
    // Вход: path — путь к ресурсу.
    // Результат: Asset.
    private static async Task<Asset> ReadAssetAsync(string path)
    {
        var fileName = Path.GetFileName(path);
        if (new FileInfo(path).Length is < 1 or > 5_242_880)
            throw new InvalidOperationException($"Image outside the allowed size range: {fileName}.");

        var bytes = await File.ReadAllBytesAsync(path);
        if (bytes.Length is < 1 or > 5_242_880)
            throw new InvalidOperationException($"Image outside the allowed size range: {fileName}.");
        var mime = Path.GetExtension(path).ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" when bytes.AsSpan().StartsWith(new byte[] { 0xff, 0xd8, 0xff }) => "image/jpeg",
            ".png" when bytes.AsSpan().StartsWith(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }) => "image/png",
            ".webp" when bytes.Length >= 12 && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8) &&
                bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8) => "image/webp",
            _ => throw new InvalidOperationException($"Unsupported or mismatched image format: {fileName}.")
        };
        return new Asset(ValidateId(Path.GetFileNameWithoutExtension(path)), fileName, mime, bytes.Length,
            Convert.ToHexString(SHA256.HashData(bytes)));
    }

    // ResolveCover — определяет обложку.
    // Вход: assets — набор медиафайлов; id — ключ искомого объекта; cover — обложку.
    // Результат: string? или null при отсутствии данных.
    private static string? ResolveCover(IReadOnlyDictionary<string, Asset> assets, string id, string? cover)
    {
        if (cover is not null && !assets.ContainsKey(cover))
            throw new InvalidOperationException($"Publication {id} references missing cover {cover}.");

        return cover ?? (int.TryParse(id, CultureInfo.InvariantCulture, out _) && assets.ContainsKey(id) ? id : null);
    }

    // FindImages — извлекает из Markdown ссылки на встроенные изображения.
    // Вход: assets — набор медиафайлов; id — ключ искомого объекта; body — содержимое запроса.
    // Результат: string[].
    private static string[] FindImages(IReadOnlyDictionary<string, Asset> assets, string id, string body)
    {
        const string prefix = "/api/images/";
        var urls = Markdown.Parse(body).Descendants<LinkInline>()
            .Where(link => link.IsImage)
            .Select(link => link.GetDynamicUrl?.Invoke() ?? link.Url)
            .OfType<string>()
            .Where(url => url.StartsWith(prefix, StringComparison.Ordinal));

        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var url in urls)
        {
            var key = Uri.UnescapeDataString(url[prefix.Length..].Split('?', '#')[0]);
            if (!assets.ContainsKey(key))
                throw new InvalidOperationException($"Publication {id} references missing inline image {key}.");
            ids.Add(key);
        }
        return ids.Order(StringComparer.Ordinal).ToArray();
    }

    // RevisionFields — собирает поля материала для записи в историю изменений.
    // Вход: item — текущая запись.
    // Результат: Dictionary<string, string>.
    private static Dictionary<string, string> RevisionFields(Publication item)
    {
        var fields = new Dictionary<string, string>
        {
            ["title"] = JsonSerializer.Serialize(item.Title),
            ["summary"] = JsonSerializer.Serialize(item.Summary),
            ["coverMediaId"] = JsonSerializer.Serialize(item.CoverId),
            ["commentsEnabled"] = JsonSerializer.Serialize(item.CommentsEnabled)
        };
        if (item.Kind == "news")
        {
            fields["bodyMarkdown"] = JsonSerializer.Serialize(item.Body);
            fields["coverAlt"] = JsonSerializer.Serialize(item.CoverAlt);
            fields["coverCaption"] = JsonSerializer.Serialize(item.CoverCaption);
        }
        else if (item.Sections is { } sections)
        {
            fields["version"] = JsonSerializer.Serialize(item.Version);
            fields["releaseDate"] = JsonSerializer.Serialize(item.ReleaseDate);
            fields["sections.newFeatures"] = JsonSerializer.Serialize(sections.NewFeatures);
            fields["sections.changes"] = JsonSerializer.Serialize(sections.Changes);
            fields["sections.fixes"] = JsonSerializer.Serialize(sections.Fixes);
            fields["sections.balance"] = JsonSerializer.Serialize(sections.Balance);
        }
        return fields;
    }

    // ValidateId — проверяет формат идентификатора импортируемой записи.
    // Вход: id — ключ искомого объекта.
    // Результат: string.
    private static string ValidateId(string id) =>
        id.Length is > 0 and <= 128 && id == id.Trim() && id is not ("." or "..") &&
        id.IndexOfAny(['/', '\\', ':', '?', '#']) < 0 && !id.Any(char.IsControl)
            ? id
            : throw new InvalidOperationException($"Invalid legacy public ID: {id}.");

    // NonBlank — отбрасывает пустые строки и пробелы.
    // Вход: value — проверяемое значение.
    // Результат: string? или null при отсутствии данных.
    private static string? NonBlank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    // Date — форматирует дату.
    // Вход: value — проверяемое значение.
    // Результат: DateTime? или null при отсутствии данных.
    private static DateTime? Date(DateTimeOffset? value) => value?.UtcDateTime;

    // Запись Asset — данные для обмена (LegacyInput).
    // Поля: Id, FileName, Mime, Size, Digest.
    private sealed record Asset(string Id, string FileName, string Mime, int Size, string Digest);
    // Запись Publication — данные для обмена (LegacyInput).
    // Поля: Kind, Id, Title, Summary, CoverId, PublishedAt, EditedAt, Published, CommentsEnabled, Body, CoverAlt, CoverCaption, Version, ReleaseDate, Sections, InlineIds.
    private sealed record Publication(string Kind, string Id, string Title, string Summary, string? CoverId,
        DateTime? PublishedAt, DateTime? EditedAt, bool Published, bool CommentsEnabled, string? Body,
        string? CoverAlt, string? CoverCaption, string? Version, DateOnly? ReleaseDate, UpdateSections? Sections, string[] InlineIds);
}
