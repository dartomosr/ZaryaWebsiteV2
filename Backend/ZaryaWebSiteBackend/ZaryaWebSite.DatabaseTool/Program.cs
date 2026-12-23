// Модуль Program.cs — создание схемы, импорт и подготовка учётной записи SQL.
using System.Data;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

if (args is not ([("schema" or "import" or "reimport" or "local-runtime"), var repository]))
{
    Console.Error.WriteLine("Usage: DatabaseTool <schema|import|reimport|local-runtime> <repository-root>");
    return 2;
}

try
{
    var connectionString = Environment.GetEnvironmentVariable("ZARYA_DATABASE_ADMIN_CONNECTION");
    if (string.IsNullOrWhiteSpace(connectionString))
        throw new InvalidOperationException("Set ZARYA_DATABASE_ADMIN_CONNECTION for the database operator.");

    var options = new SqlConnectionStringBuilder(connectionString)
    {
        InitialCatalog = args[0] == "schema" ? "master" : "ZaryaWebsite"
    };
    var scripts = Path.Combine(repository, "Backend", "Database");
    await using var database = new SqlConnection(options.ConnectionString);
    await database.OpenAsync();

    switch (args[0])
    {
        case "schema":
            await ApplySchemaAsync(database, scripts);
            break;
        case "import":
        case "reimport":
            if (args[0] == "import" && await LegacyImportCompletedAsync(database))
            {
                Console.WriteLine("Legacy publications were already imported; skipping the one-time import.");
                break;
            }
            var input = await LegacyInput.LoadAsync(Path.Combine(repository, "Storage"));
            using (var import = new SqlCommand(await File.ReadAllTextAsync(Path.Combine(scripts, "ImportLegacy.sql")), database))
            {
                import.CommandTimeout = 120;
                import.Parameters.Add("@Payload", SqlDbType.NVarChar, -1).Value = input.Json;
                await import.ExecuteNonQueryAsync();
            }
            Console.WriteLine($"Verified {input.NewsCount} news, {input.UpdatesCount} updates, {input.AssetCount} assets.");
            break;
        case "local-runtime":
            await PrepareLocalRuntimeAsync(database, options.DataSource);
            break;
    }
    return 0;
}
catch (SqlException error)
{
    foreach (SqlError item in error.Errors)
        Console.Error.WriteLine($"SQL {item.Number}, line {item.LineNumber}: {item.Message}");
    return 1;
}
catch (Exception error) when (error is IOException or ArgumentException or InvalidOperationException or System.Text.Json.JsonException)
{
    Console.Error.WriteLine(error.Message);
    return 1;
}

// LegacyImportCompletedAsync — проверяет наличие записей первого импорта.
// Вход: database — подключение к данным.
// Результат: true при выполнении условия, иначе false.
static async Task<bool> LegacyImportCompletedAsync(SqlConnection database)
{
    using var command = new SqlCommand("SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM ops.LegacyPublicationImport) THEN 1 ELSE 0 END AS bit)", database);
    return (bool)(await command.ExecuteScalarAsync() ?? false);
}

// ApplySchemaAsync — применяет скрипты схемы под блокировкой SQL Server.
// Вход: database — подключение к данным; scripts — каталог SQL-скриптов.
// Результат: задача без возвращаемого значения.
static async Task ApplySchemaAsync(SqlConnection database, string scripts)
{
    using (var gate = new SqlCommand("""
        DECLARE @result int;
        EXEC @result = sys.sp_getapplock @Resource = N'ZaryaWebsite/schema',
            @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 30000;
        IF @result < 0 THROW 51100, 'Could not acquire the ZaryaWebsite schema lock.', 1;
        """, database))
        await gate.ExecuteNonQueryAsync();

    var migrations = new[]
    {
        ("00_CreateDatabase.sql", (string?)null),
        ("01_CreateSchema.sql", "OBJECT_ID(N'ZaryaWebsite.rpt.DailyOperationalSummary', N'U')"),
        ("02_CreateIndexes.sql", "(SELECT index_id FROM ZaryaWebsite.sys.indexes WHERE object_id = OBJECT_ID(N'ZaryaWebsite.ops.PublicationBatchItem') AND name = N'IX_PublicationBatchItem_Resource')"),
        ("03_CreateViews.sql", null),
        ("04_CreateProcedures.sql", null),
        ("05_SeedCatalogs.sql", null),
        ("06_GrantRoles.sql", null),
        ("07_PublicRead.sql", null),
        ("08_AccountSecurity.sql", "(SELECT index_id FROM ZaryaWebsite.sys.indexes WHERE object_id = OBJECT_ID(N'ZaryaWebsite.account.RecoveryCode') AND name = N'IX_RecoveryCode_User')"),
    };
    foreach (var (file, marker) in migrations)
    {
        if (marker is not null)
        {
            using var check = new SqlCommand($"SELECT {marker}", database);
            if (await check.ExecuteScalarAsync() is not (null or DBNull))
            {
                Console.WriteLine($"Already applied {file}");
                continue;
            }
        }

        var script = await File.ReadAllTextAsync(Path.Combine(scripts, file));
        foreach (var batch in Regex.Split(script, @"^[ \t]*GO[ \t]*\r?$", RegexOptions.Multiline | RegexOptions.IgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(batch))
                continue;
            using var command = new SqlCommand(batch, database) { CommandTimeout = 120 };
            await command.ExecuteNonQueryAsync();
        }
        Console.WriteLine($"Applied {file}");
    }
}

// PrepareLocalRuntimeAsync — настраивает ограниченные права локального процесса API.
// Вход: database — подключение к данным; server — адрес или процесс сервера.
// Результат: задача без возвращаемого значения.
static async Task PrepareLocalRuntimeAsync(SqlConnection database, string server)
{
    if (!server.Equals("tcp:127.0.0.1,14333", StringComparison.OrdinalIgnoreCase))
        throw new InvalidOperationException("The local runtime command is reserved for the project Docker instance.");

    var password = Environment.GetEnvironmentVariable("ZARYA_LOCAL_RUNTIME_PASSWORD");
    if (password is null || !Regex.IsMatch(password, @"\AZr!9[a-f0-9]{64}\z"))
        throw new InvalidOperationException("Expected a generated local runtime password.");

    using var command = new SqlCommand("""
        IF SUSER_ID(N'zarya_local_runtime') IS NULL
        BEGIN
            DECLARE @statement nvarchar(max) = N'CREATE LOGIN [zarya_local_runtime] WITH PASSWORD = '
                + QUOTENAME(@Password, '''') + N', CHECK_POLICY = ON, DEFAULT_DATABASE = [ZaryaWebsite]';
            EXEC sys.sp_executesql @statement;
        END;
        IF DATABASE_PRINCIPAL_ID(N'zarya_local_runtime') IS NULL
            CREATE USER [zarya_local_runtime] FOR LOGIN [zarya_local_runtime];
        IF IS_ROLEMEMBER(N'zarya_runtime', N'zarya_local_runtime') <> 1
            ALTER ROLE zarya_runtime ADD MEMBER [zarya_local_runtime];
        """, database);
    command.Parameters.Add("@Password", SqlDbType.NVarChar, 128).Value = password;
    await command.ExecuteNonQueryAsync();
}
