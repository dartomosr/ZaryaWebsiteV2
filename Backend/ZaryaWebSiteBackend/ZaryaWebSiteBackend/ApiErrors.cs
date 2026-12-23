// Модуль ApiErrors.cs — формирование единообразных HTTP-ошибок.
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.DTO.Response;

namespace ZaryaWebSite.WebApi;

// Класс ApiErrors — формирование единообразных HTTP-ошибок.
internal static class ApiErrors
{
    // InvalidRequest — создаёт ответ 400 с пояснением ошибки ввода.
    // Вход: context — контекст выполнения операции.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    internal static IActionResult InvalidRequest(ActionContext context)
    {
        var response = context.HttpContext.Response;
        response.Headers.CacheControl = "no-store";
        var field = context.ModelState.FirstOrDefault(entry => entry.Value?.Errors.Count > 0).Key;
        var detail = field?.TrimStart('$', '.').ToLowerInvariant() switch
        {
            "username" => "Логин должен содержать от 3 до 30 латинских букв, цифр или знаков подчёркивания.",
            "displayname" => "Укажите имя длиной от 3 до 30 символов.",
            "email" or "newemail" => "Укажите адрес вида name@example.com длиной до 320 символов.",
            "newpassword" or "password" => "Проверьте длину пароля. Новый пароль должен содержать 8–128 символов, букву и цифру.",
            "text" => "Введите текст комментария длиной от 1 до 1000 символов.",
            "reason" => "Сократите причину до 1000 символов.",
            "scheduledat" or "expiresat" => "Укажите существующую дату и время с часовым поясом.",
            _ => null
        };
        return new JsonResult(detail is null ? CreateError(StatusCodes.Status400BadRequest) : new ErrorResponseDto("INVALID_REQUEST", detail))
        {
            StatusCode = StatusCodes.Status400BadRequest
        };
    }

    // HandleExceptionsAsync — преобразует сбой обработки запроса в HTTP-ответ.
    // Вход: context — контекст выполнения операции; next — следующий обработчик или состояние.
    // Результат: задача без возвращаемого значения.
    internal static async Task HandleExceptionsAsync(HttpContext context, RequestDelegate next)
    {
        try
        {
            await next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = StatusCodes.Status499ClientClosedRequest;
            }
        }
        catch (Exception error) when (!context.Response.HasStarted && !context.RequestAborted.IsCancellationRequested)
        {
            var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();
            logger.LogError(error, "Request {RequestId} failed.", context.TraceIdentifier);
            context.Response.Clear();
            var statusCode = error is IOException
                ? StatusCodes.Status503ServiceUnavailable
                : StatusCodes.Status500InternalServerError;
            await WriteAsync(context, statusCode);
        }
    }

    // WriteAsync — записывает значение в выходной поток.
    // Вход: context — контекст выполнения операции; statusCode — код ответа HTTP.
    // Результат: задача без возвращаемого значения.
    internal static Task WriteAsync(HttpContext context, int statusCode)
    {
        context.Response.StatusCode = statusCode;
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsJsonAsync(CreateError(statusCode), options: null, contentType: "application/json");
    }

    // CreateError — сопоставляет коду HTTP безопасное описание ошибки.
    // Вход: statusCode — код ответа HTTP.
    // Результат: ErrorResponseDto.
    private static ErrorResponseDto CreateError(int statusCode)
    {
        return statusCode switch
        {
            StatusCodes.Status400BadRequest => new ErrorResponseDto("INVALID_REQUEST", "The request parameters are invalid."),
            StatusCodes.Status401Unauthorized => new ErrorResponseDto("UNAUTHORIZED", "Sign in to continue."),
            StatusCodes.Status403Forbidden => new ErrorResponseDto("FORBIDDEN", "Access is forbidden."),
            StatusCodes.Status404NotFound => new ErrorResponseDto("NOT_FOUND", "The requested resource was not found."),
            StatusCodes.Status429TooManyRequests => new ErrorResponseDto("TOO_MANY_REQUESTS", "Try again later."),
            StatusCodes.Status503ServiceUnavailable => new ErrorResponseDto("SERVICE_UNAVAILABLE", "The service is temporarily unavailable."),
            _ => new ErrorResponseDto("INTERNAL_ERROR", "An unexpected error occurred.")
        };
    }
}
