using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.DTO.Response;

namespace ZaryaWebSite.WebApi;

internal static class ApiErrors
{
    internal static IActionResult InvalidRequest(ActionContext context)
    {
        var response = context.HttpContext.Response;
        response.Headers.CacheControl = "no-store";
        return new JsonResult(CreateError(StatusCodes.Status400BadRequest))
        {
            StatusCode = StatusCodes.Status400BadRequest
        };
    }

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

    internal static Task WriteAsync(HttpContext context, int statusCode)
    {
        context.Response.StatusCode = statusCode;
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsJsonAsync(CreateError(statusCode), options: null, contentType: "application/json");
    }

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
