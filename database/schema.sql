-- DailyLevel (Solo Leveling Daily System) - MySQL 8 Schema
-- Database: dailylevel

CREATE DATABASE IF NOT EXISTS `dailylevel`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `dailylevel`;

CREATE TABLE IF NOT EXISTS `player_profile` (
  `id` INT PRIMARY KEY,
  `hunter_name` VARCHAR(80) NOT NULL DEFAULT 'Hunter',
  `title` VARCHAR(80) NOT NULL DEFAULT 'Awakened Novice',
  `level` INT NOT NULL DEFAULT 1,
  `current_xp` INT NOT NULL DEFAULT 0,
  `total_xp` INT NOT NULL DEFAULT 0,
  `stat_points` INT NOT NULL DEFAULT 3,
  `stat_str` INT NOT NULL DEFAULT 10,
  `stat_int` INT NOT NULL DEFAULT 10,
  `stat_dis` INT NOT NULL DEFAULT 10,
  `stat_fin` INT NOT NULL DEFAULT 10,
  `stat_vit` INT NOT NULL DEFAULT 10,
  `stat_wis` INT NOT NULL DEFAULT 10,
  `streak_days` INT NOT NULL DEFAULT 0,
  `best_streak` INT NOT NULL DEFAULT 0,
  `last_active_date` DATE NULL,
  `monthly_budget` BIGINT NOT NULL DEFAULT 2500000,
  `daily_study_target_min` INT NOT NULL DEFAULT 60,
  `sound_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_checkups` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `checkup_date` DATE NOT NULL UNIQUE,
  `mood` TINYINT NOT NULL DEFAULT 3,
  `energy` TINYINT NOT NULL DEFAULT 3,
  `sleep_hours` DECIMAL(4,1) NOT NULL DEFAULT 7.0,
  `water_glasses` INT NOT NULL DEFAULT 0,
  `focus_score` TINYINT NOT NULL DEFAULT 3,
  `gratitude` TEXT NULL,
  `reflection` TEXT NULL,
  `xp_awarded` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `quest_templates` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) NULL,
  `category` VARCHAR(40) NOT NULL DEFAULT 'Umum',
  `stat_type` ENUM('STR','INT','DIS','FIN','VIT','WIS') NOT NULL DEFAULT 'DIS',
  `target_value` INT NOT NULL DEFAULT 1,
  `unit` VARCHAR(32) NOT NULL DEFAULT 'kali',
  `xp_reward` INT NOT NULL DEFAULT 35,
  `rank_label` VARCHAR(4) NOT NULL DEFAULT 'E',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_quest_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `template_id` INT NOT NULL,
  `quest_date` DATE NOT NULL,
  `progress` INT NOT NULL DEFAULT 0,
  `target_value` INT NOT NULL DEFAULT 1,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `xp_awarded` INT NOT NULL DEFAULT 0,
  `completed_at` DATETIME NULL,
  UNIQUE KEY `uniq_template_date` (`template_id`, `quest_date`),
  CONSTRAINT `fk_quest_log_template`
    FOREIGN KEY (`template_id`) REFERENCES `quest_templates`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `quest_bonus_claims` (
  `quest_date` DATE PRIMARY KEY,
  `xp_awarded` INT NOT NULL DEFAULT 100,
  `claimed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `todos` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `priority` ENUM('low','medium','high','critical') NOT NULL DEFAULT 'medium',
  `category` VARCHAR(40) NOT NULL DEFAULT 'Umum',
  `due_date` DATE NULL,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `xp_reward` INT NOT NULL DEFAULT 25,
  `xp_awarded` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_todos_status_due` (`completed`, `due_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `transactions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `tx_type` ENUM('income','expense') NOT NULL,
  `amount` BIGINT NOT NULL,
  `category` VARCHAR(40) NOT NULL DEFAULT 'Lainnya',
  `payment_method` VARCHAR(30) NOT NULL DEFAULT 'Cash',
  `note` VARCHAR(255) NULL,
  `tx_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_tx_date_type` (`tx_date`, `tx_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `saving_goals` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `target_amount` BIGINT NOT NULL,
  `current_amount` BIGINT NOT NULL DEFAULT 0,
  `deadline` DATE NULL,
  `note` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notes` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `title` VARCHAR(160) NOT NULL,
  `content` LONGTEXT NOT NULL,
  `category` VARCHAR(40) NOT NULL DEFAULT 'Harian',
  `tags` VARCHAR(255) NULL,
  `color_accent` VARCHAR(20) NOT NULL DEFAULT 'cyan',
  `is_pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_notes_pin_updated` (`is_pinned`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `study_sessions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `subject` VARCHAR(80) NOT NULL DEFAULT 'Fokus Umum',
  `mode` ENUM('focus','break','review') NOT NULL DEFAULT 'focus',
  `duration_min` INT NOT NULL DEFAULT 25,
  `completed` TINYINT(1) NOT NULL DEFAULT 1,
  `note` VARCHAR(255) NULL,
  `session_date` DATE NOT NULL,
  `xp_awarded` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_study_date` (`session_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `flashcards` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `deck` VARCHAR(60) NOT NULL DEFAULT 'Umum',
  `question` TEXT NOT NULL,
  `answer` TEXT NOT NULL,
  `ease` INT NOT NULL DEFAULT 2,
  `interval_days` INT NOT NULL DEFAULT 1,
  `reviews_count` INT NOT NULL DEFAULT 0,
  `next_review_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_flashcards_review` (`next_review_date`, `deck`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `achievements` (
  `code` VARCHAR(40) PRIMARY KEY,
  `name` VARCHAR(80) NOT NULL,
  `description` VARCHAR(200) NOT NULL,
  `rank_tier` VARCHAR(16) NOT NULL DEFAULT 'E-Rank',
  `xp_bonus` INT NOT NULL DEFAULT 50,
  `unlocked` TINYINT(1) NOT NULL DEFAULT 0,
  `unlocked_at` DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `xp_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `source_type` VARCHAR(30) NOT NULL,
  `amount` INT NOT NULL,
  `stat_type` VARCHAR(8) NULL,
  `reason` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_xp_logs_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chat_messages` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `role` ENUM('user','assistant','system') NOT NULL,
  `content` LONGTEXT NOT NULL,
  `provider` VARCHAR(40) NOT NULL DEFAULT 'offline',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_settings` (
  `setting_key` VARCHAR(64) PRIMARY KEY,
  `setting_value` TEXT NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
