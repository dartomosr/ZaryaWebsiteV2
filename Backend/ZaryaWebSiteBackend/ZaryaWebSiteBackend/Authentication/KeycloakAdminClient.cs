// Модуль KeycloakAdminClient.cs — операции с пользователями через Keycloak Admin API.
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ZaryaWebSite.WebApi.Authentication;

// Класс KeycloakAdminClient — операции с пользователями через Keycloak Admin API.
// Зависимости: clients — фабрика HTTP-клиентов; configuration — настройки приложения.
public sealed class KeycloakAdminClient(IHttpClientFactory clients, IConfiguration configuration)
{
    // RegisterAsync — создаёт учётную запись и запускает подтверждение адреса.
    // Вход: username — логин пользователя; displayName — имя для отображения; email — почтовый адрес; password — пароль для проверки; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string.
    public async Task<string> RegisterAsync(string username, string displayName, string email, string password,
        CancellationToken cancellationToken)
    {
        var target = Realm();
        var token = await GetToken(target, cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(target.AdminBase, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users"));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        request.Content = JsonContent.Create(new KeycloakUser(username, email, displayName, password));
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict) throw new KeycloakAdminException(409, "account_already_exists");
        if (response.StatusCode == HttpStatusCode.Forbidden) throw new KeycloakAdminException(503, "keycloak_admin_permissions_missing");
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "keycloak_registration_unavailable");
        var location = response.Headers.Location;
        if (location is null) throw new KeycloakAdminException(503, "keycloak_user_id_missing");
        var userId = location.Segments.LastOrDefault()?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(userId)) throw new KeycloakAdminException(503, "keycloak_user_id_missing");

        return Uri.UnescapeDataString(userId);
    }

    // ResendVerificationAsync — повторно отправляет подтверждение адреса.
    // Вход: subject — идентификатор у поставщика входа; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task ResendVerificationAsync(string subject, CancellationToken cancellationToken)
    {
        var target = Realm();
        var token = await GetToken(target, cancellationToken);
        using var request = new HttpRequestMessage(HttpMethod.Put,
            new Uri(target.AdminBase, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(subject)}/send-verify-email"));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        if (response.StatusCode == HttpStatusCode.Forbidden) throw new KeycloakAdminException(503, "keycloak_admin_permissions_missing");
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "verification_email_unavailable");
    }

    // ListUsersAsync — выбирает список пользователей.
    // Вход: first — начальная позиция; max — верхняя граница; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: KeycloakDirectoryUser[].
    public async Task<KeycloakDirectoryUser[]> ListUsersAsync(int first, int max, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users?first={first}&max={max}", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        return await response.Content.ReadFromJsonAsync<KeycloakDirectoryUser[]>(cancellationToken: cancellationToken) ?? [];
    }

    // GetUserAsync — получает пользователя.
    // Вход: id — ключ искомого объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: KeycloakDirectoryUser.
    public async Task<KeycloakDirectoryUser> GetUserAsync(string id, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(id)}", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        await EnsureSuccess(response);
        return await response.Content.ReadFromJsonAsync<KeycloakDirectoryUser>(cancellationToken: cancellationToken)
            ?? throw new KeycloakAdminException(503, "keycloak_user_response_invalid");
    }

    // FindByEmailAsync — ищет учётную запись по адресу почты.
    // Вход: email — почтовый адрес; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: KeycloakDirectoryUser? или null при отсутствии данных.
    public async Task<KeycloakDirectoryUser?> FindByEmailAsync(string email, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        var path = $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users?email={Uri.EscapeDataString(email)}&exact=true&first=0&max=2";
        using var request = Authorized(HttpMethod.Get, target, path, token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        var users = await response.Content.ReadFromJsonAsync<KeycloakDirectoryUser[]>(cancellationToken: cancellationToken) ?? [];
        return users.Length == 1 ? users[0] : null;
    }

    // UpdateEmailAsync — обновляет почтовый адрес.
    // Вход: userId — ключ пользователя; email — почтовый адрес; verified — Verified; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task UpdateEmailAsync(string userId, string email, bool verified, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Put, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}", token);
        request.Content = JsonContent.Create(new { email, emailVerified = verified });
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
    }

    // SetPasswordAsync — устанавливает пароль.
    // Вход: userId — ключ пользователя; password — пароль для проверки; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task SetPasswordAsync(string userId, string password, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Put, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/reset-password", token);
        request.Content = JsonContent.Create(new { type = "password", value = password, temporary = false });
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        await LogoutUserAsync(userId, target, token, cancellationToken);
    }

    // DeleteUserAsync — удаляет пользователя.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task DeleteUserAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Delete, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        await EnsureSuccess(response);
    }

    // LogoutUserAsync — завершает сеансы пользователя в Keycloak.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task LogoutUserAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        await LogoutUserAsync(userId, target, token, cancellationToken);
    }

    // GetRealmRoleNamesAsync — читает названия ролей пользователя в Keycloak.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string[].
    public async Task<string[]> GetRealmRoleNamesAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        var roles = await response.Content.ReadFromJsonAsync<KeycloakRealmRole[]>(cancellationToken: cancellationToken) ?? [];
        return roles.Select(role => role.Name).ToArray();
    }

    // HasTotpAsync — проверяет наличие настроенного одноразового кода.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> HasTotpAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/credentials", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        var credentials = await response.Content.ReadFromJsonAsync<KeycloakCredential[]>(cancellationToken: cancellationToken) ?? [];
        return credentials.Any(credential => string.Equals(credential.Type, "otp", StringComparison.OrdinalIgnoreCase));
    }

    // RemoveTotpCredentialsAsync — сбрасывает привязку приложения-аутентификатора.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task RemoveTotpCredentialsAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var list = Authorized(HttpMethod.Get, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/credentials", token);
        using var listResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(list, cancellationToken);
        await EnsureSuccess(listResponse);
        var credentials = await listResponse.Content.ReadFromJsonAsync<KeycloakCredential[]>(cancellationToken: cancellationToken) ?? [];
        foreach (var credential in credentials.Where(item => string.Equals(item.Type, "otp", StringComparison.OrdinalIgnoreCase)))
        {
            using var delete = Authorized(HttpMethod.Delete, target,
                $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/credentials/{Uri.EscapeDataString(credential.Id)}", token);
            using var deleteResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(delete, cancellationToken);
            await EnsureSuccess(deleteResponse);
        }
        await LogoutUserAsync(userId, target, token, cancellationToken);
    }

    // SendActionsEmailAsync — отправляет пользователю письмо для выполнения действий с аккаунтом.
    // Вход: userId — ключ пользователя; actions — Actions; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task SendActionsEmailAsync(string userId, string[] actions, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Put, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/execute-actions-email", token);
        request.Content = JsonContent.Create(actions);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
    }

    // SetRoleAsync — устанавливает роль.
    // Вход: userId — ключ пользователя; roleName — название роли; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task SetRoleAsync(string userId, string? roleName, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var mappingRequest = Authorized(HttpMethod.Get, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", token);
        using var mappingResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(mappingRequest, cancellationToken);
        if (mappingResponse.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        await EnsureSuccess(mappingResponse);
        var current = await mappingResponse.Content.ReadFromJsonAsync<KeycloakRealmRole[]>(cancellationToken: cancellationToken) ?? [];
        KeycloakRealmRole? targetRole = null;
        if (roleName is not null)
        {
            using var roleRequest = Authorized(HttpMethod.Get, target,
                $"admin/realms/{Uri.EscapeDataString(target.Realm)}/roles/{Uri.EscapeDataString(roleName)}", token);
            using var roleResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(roleRequest, cancellationToken);
            if (roleResponse.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(503, "keycloak_role_not_configured");
            await EnsureSuccess(roleResponse);
            targetRole = await roleResponse.Content.ReadFromJsonAsync<KeycloakRealmRole>(cancellationToken: cancellationToken)
                ?? throw new KeycloakAdminException(503, "keycloak_role_response_invalid");
        }
        var remove = current.Where(role => (role.Name is "owner" or "admin" or "moderator") && role.Id != targetRole?.Id).ToArray();
        if (remove.Length > 0)
        {
            using var delete = Authorized(HttpMethod.Delete, target,
                $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", token);
            delete.Content = JsonContent.Create(remove);
            using var deleteResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(delete, cancellationToken);
            await EnsureSuccess(deleteResponse);
        }
        if (targetRole is not null && !current.Any(role => role.Id == targetRole.Id))
        {
            using var add = Authorized(HttpMethod.Post, target,
                $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", token);
            add.Content = JsonContent.Create(new[] { targetRole });
            using var addResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(add, cancellationToken);
            await EnsureSuccess(addResponse);
        }
        await LogoutUserAsync(userId, target, token, cancellationToken);
    }

    // LogoutUserAsync — завершает сеансы пользователя в Keycloak.
    // Вход: userId — ключ пользователя; target — целевой объект; token — маркер подтверждения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    private async Task LogoutUserAsync(string userId, KeycloakTarget target, string token, CancellationToken cancellationToken)
    {
        using var logout = Authorized(HttpMethod.Post, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/logout", token);
        using var logoutResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(logout, cancellationToken);
        await EnsureSuccess(logoutResponse);
    }

    // Authorized — проверяет полномочия пользователя.
    // Вход: method — способ выполнения запроса; target — целевой объект; relativePath — Relative Path; token — маркер подтверждения.
    // Результат: HttpRequestMessage.
    private HttpRequestMessage Authorized(HttpMethod method, KeycloakTarget target, string relativePath, string token)
    {
        var request = new HttpRequestMessage(method, new Uri(target.AdminBase, relativePath));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        return request;
    }

    // EnsureSuccess — проверяет ответ внешней службы и сообщает о сбое.
    // Вход: response — полученный ответ.
    // Результат: задача без возвращаемого значения.
    private static async Task EnsureSuccess(HttpResponseMessage response)
    {
        if (response.StatusCode == HttpStatusCode.Forbidden) throw new KeycloakAdminException(503, "keycloak_admin_permissions_missing");
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "keycloak_admin_operation_failed");
    }

    // GetToken — получает токен доступа для последующего запроса.
    // Вход: target — целевой объект; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string.
    private async Task<string> GetToken(KeycloakTarget target, CancellationToken cancellationToken)
    {
        var clientId = configuration["Keycloak:ClientId"];
        var secret = configuration["Keycloak:ClientSecret"];
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(secret))
            throw new KeycloakAdminException(503, "keycloak_admin_not_configured");
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).PostAsync(
            new Uri(target.AdminBase, $"realms/{Uri.EscapeDataString(target.Realm)}/protocol/openid-connect/token"),
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "client_credentials", ["client_id"] = clientId, ["client_secret"] = secret
            }), cancellationToken);
        if (response.StatusCode == HttpStatusCode.Unauthorized || response.StatusCode == HttpStatusCode.BadRequest)
            throw new KeycloakAdminException(503, "keycloak_service_account_not_enabled");
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "keycloak_admin_unavailable");
        var body = await response.Content.ReadFromJsonAsync<TokenResponse>(cancellationToken: cancellationToken);
        return body?.AccessToken ?? throw new KeycloakAdminException(503, "keycloak_admin_token_missing");
    }

    // Realm — определяет область пользователей Keycloak.
    // Вход: нет параметров.
    // Результат: KeycloakTarget.
    private KeycloakTarget Realm()
    {
        var authority = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (!Uri.TryCreate(authority, UriKind.Absolute, out var uri)) throw new KeycloakAdminException(503, "keycloak_not_configured");
        var path = uri.AbsolutePath.TrimEnd('/');
        var marker = path.LastIndexOf("/realms/", StringComparison.OrdinalIgnoreCase);
        if (marker < 0 || marker + 8 >= path.Length) throw new KeycloakAdminException(503, "keycloak_authority_invalid");
        var realm = Uri.UnescapeDataString(path[(marker + 8)..]);
        var baseUri = new UriBuilder(uri.Scheme, uri.Host, uri.IsDefaultPort ? -1 : uri.Port, path[..(marker + 1)]).Uri;
        return new KeycloakTarget(baseUri, realm);
    }

    // Запись KeycloakTarget — данные для обмена (KeycloakAdminClient).
    // Поля: AdminBase, Realm.
    private sealed record KeycloakTarget(Uri AdminBase, string Realm);
    // Запись TokenResponse — данные для обмена (KeycloakAdminClient).
    // Поля: AccessToken.
    private sealed record TokenResponse([property: JsonPropertyName("access_token")] string? AccessToken);
    // Запись KeycloakDirectoryUser — данные для обмена (KeycloakAdminClient).
    // Поля: Id, Username, Email, FirstName, Enabled, EmailVerified, CreatedTimestamp, Attributes.
    public sealed record KeycloakDirectoryUser(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("username")] string Username,
        [property: JsonPropertyName("email")] string Email,
        [property: JsonPropertyName("firstName")] string? FirstName,
        [property: JsonPropertyName("enabled")] bool Enabled,
        [property: JsonPropertyName("emailVerified")] bool EmailVerified,
        [property: JsonPropertyName("createdTimestamp")] long? CreatedTimestamp,
        [property: JsonPropertyName("attributes")] Dictionary<string, JsonElement>? Attributes);
    // Запись KeycloakRealmRole — данные для обмена (KeycloakAdminClient).
    // Поля: Id, Name.
    private sealed record KeycloakRealmRole(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string Name);
    // Запись KeycloakCredential — данные для обмена (KeycloakAdminClient).
    // Поля: Type, Id.
    private sealed record KeycloakCredential([property: JsonPropertyName("type")] string Type, [property: JsonPropertyName("id")] string Id);
    // Класс KeycloakUser — описывает пользователя поставщика идентификации.
    private sealed class KeycloakUser
    {
        // KeycloakUser — описывает пользователя поставщика идентификации.
        // Вход: username — логин пользователя; email — почтовый адрес; displayName — имя для отображения; password — пароль для проверки.
        // Результат: инициализированный экземпляр.
        public KeycloakUser(string username, string email, string displayName, string password)
        { Username = username; Email = email; DisplayName = displayName; Password = password; }
        [JsonPropertyName("username")] public string Username { get; }
        [JsonPropertyName("email")] public string Email { get; }
        [JsonPropertyName("enabled")] public bool Enabled => true;
        [JsonPropertyName("emailVerified")] public bool EmailVerified => false;
        [JsonPropertyName("firstName")] public string DisplayName { get; }
        [JsonPropertyName("credentials")] public object[] Credentials => [new { type = "password", value = Password, temporary = false }];
        [JsonPropertyName("attributes")] public Dictionary<string, string[]> Attributes => new() { ["displayName"] = [DisplayName] };
        [JsonIgnore] private string Password { get; }
    }
}

// Класс KeycloakAdminException — представление данных Keycloak Admin Exception.
// Зависимости: statusCode — код ответа HTTP; code — код операции или подтверждения.
public sealed class KeycloakAdminException(int statusCode, string code) : Exception(code)
{
    public int StatusCode { get; } = statusCode;
}
