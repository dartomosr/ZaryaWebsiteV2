// Модуль ErrorResponseDto.cs — операции раздела Response.
namespace ZaryaWebSite.WebApi.DTO.Response;

// Запись ErrorResponseDto — данные для обмена (ErrorResponseDto).
// Поля: Code, Message.
public record ErrorResponseDto(string Code, string Message);
