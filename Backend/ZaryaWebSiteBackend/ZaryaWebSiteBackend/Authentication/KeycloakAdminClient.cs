using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ZaryaWebSite.WebApi.Authentication;

public sealed class KeycloakAdminClient(IHttpClientFactory clients, IConfiguration configuration)
{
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

    public async Task<KeycloakDirectoryUser[]> ListUsersAsync(int first, int max, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users?first={first}&max={max}", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        return await response.Content.ReadFromJsonAsync<KeycloakDirectoryUser[]>(cancellationToken: cancellationToken) ?? [];
    }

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

    public async Task UpdateEmailAsync(string userId, string email, bool verified, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Put, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}", token);
        request.Content = JsonContent.Create(new { email, emailVerified = verified });
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
    }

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

    public async Task DeleteUserAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Delete, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        await EnsureSuccess(response);
    }

    public async Task LogoutUserAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        await LogoutUserAsync(userId, target, token, cancellationToken);
    }

    public async Task<string[]> GetRealmRoleNamesAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/role-mappings/realm", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        var roles = await response.Content.ReadFromJsonAsync<KeycloakRealmRole[]>(cancellationToken: cancellationToken) ?? [];
        return roles.Select(role => role.Name).ToArray();
    }

    public async Task<bool> HasTotpAsync(string userId, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Get, target, $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/credentials", token);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
        var credentials = await response.Content.ReadFromJsonAsync<KeycloakCredential[]>(cancellationToken: cancellationToken) ?? [];
        return credentials.Any(credential => string.Equals(credential.Type, "otp", StringComparison.OrdinalIgnoreCase));
    }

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

    public async Task SendActionsEmailAsync(string userId, string[] actions, CancellationToken cancellationToken)
    {
        var target = Realm(); var token = await GetToken(target, cancellationToken);
        using var request = Authorized(HttpMethod.Put, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/execute-actions-email", token);
        request.Content = JsonContent.Create(actions);
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(request, cancellationToken);
        await EnsureSuccess(response);
    }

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

    private async Task LogoutUserAsync(string userId, KeycloakTarget target, string token, CancellationToken cancellationToken)
    {
        using var logout = Authorized(HttpMethod.Post, target,
            $"admin/realms/{Uri.EscapeDataString(target.Realm)}/users/{Uri.EscapeDataString(userId)}/logout", token);
        using var logoutResponse = await clients.CreateClient(nameof(KeycloakAdminClient)).SendAsync(logout, cancellationToken);
        await EnsureSuccess(logoutResponse);
    }

    private HttpRequestMessage Authorized(HttpMethod method, KeycloakTarget target, string relativePath, string token)
    {
        var request = new HttpRequestMessage(method, new Uri(target.AdminBase, relativePath));
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        return request;
    }

    private static async Task EnsureSuccess(HttpResponseMessage response)
    {
        if (response.StatusCode == HttpStatusCode.Forbidden) throw new KeycloakAdminException(503, "keycloak_admin_permissions_missing");
        if (response.StatusCode == HttpStatusCode.NotFound) throw new KeycloakAdminException(404, "account_not_found");
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "keycloak_admin_operation_failed");
    }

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

    private sealed record KeycloakTarget(Uri AdminBase, string Realm);
    private sealed record TokenResponse([property: JsonPropertyName("access_token")] string? AccessToken);
    public sealed record KeycloakDirectoryUser(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("username")] string Username,
        [property: JsonPropertyName("email")] string Email,
        [property: JsonPropertyName("firstName")] string? FirstName,
        [property: JsonPropertyName("enabled")] bool Enabled,
        [property: JsonPropertyName("emailVerified")] bool EmailVerified,
        [property: JsonPropertyName("createdTimestamp")] long? CreatedTimestamp,
        [property: JsonPropertyName("attributes")] Dictionary<string, JsonElement>? Attributes);
    private sealed record KeycloakRealmRole(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string Name);
    private sealed record KeycloakCredential([property: JsonPropertyName("type")] string Type, [property: JsonPropertyName("id")] string Id);
    private sealed class KeycloakUser
    {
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

public sealed class KeycloakAdminException(int statusCode, string code) : Exception(code)
{
    public int StatusCode { get; } = statusCode;
}
