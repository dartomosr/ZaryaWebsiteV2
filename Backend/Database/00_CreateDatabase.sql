-- Модуль 00_CreateDatabase.sql — создание базы данных.
USE [master];
GO

IF CONVERT(int, SERVERPROPERTY('ProductMajorVersion')) < 16
    THROW 51000, 'SQL Server 2022 or newer is required.', 1;

IF DB_ID(N'ZaryaWebsite') IS NULL
BEGIN
    CREATE DATABASE [ZaryaWebsite];
    ALTER DATABASE [ZaryaWebsite] SET COMPATIBILITY_LEVEL = 160;
    ALTER DATABASE [ZaryaWebsite] SET ALLOW_SNAPSHOT_ISOLATION ON;
END;

IF NOT EXISTS (
    SELECT 1
    FROM sys.databases
    WHERE name = N'ZaryaWebsite'
      AND compatibility_level >= 160
      AND snapshot_isolation_state = 1
)
    THROW 51001, 'ZaryaWebsite requires compatibility level 160 or higher and ALLOW_SNAPSHOT_ISOLATION ON.', 1;
GO
