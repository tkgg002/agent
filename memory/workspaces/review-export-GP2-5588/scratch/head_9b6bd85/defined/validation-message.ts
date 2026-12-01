// defined/validation-message.ts

export const VALIDATION_MESSAGES: Record<string, { vi: string; en: string }> = {
    ERR_REQUIRED: {
        vi: "không được để trống",
        en: "is required"
    },
    ERR_INVALID_DATE: {
        vi: "phải là định dạng ngày chuẩn ISO 8601",
        en: "must be a valid ISO 8601 date string"
    },
    ERR_DATE_FR_REQUIRED: {
        vi: "Ngày bắt đầu (dateFr) là bắt buộc",
        en: "Start date (dateFr) is required"
    },
    ERR_DATE_TO_REQUIRED: {
        vi: "Ngày kết thúc (dateTo) là bắt buộc",
        en: "End date (dateTo) is required"
    },
    ERR_CREATED_AT_FROM_REQUIRED: {
        vi: "Ngày bắt đầu (createdAtFrom) là bắt buộc",
        en: "Start date (createdAtFrom) is required"
    },
    ERR_CREATED_AT_TO_REQUIRED: {
        vi: "Ngày kết thúc (createdAtTo) là bắt buộc",
        en: "End date (createdAtTo) is required"
    },
    ERR_DATE_REQUIRED_FOR_CENTRALRECON_EXPORT: {
        vi: "Vui lòng nhập thời gian tạo hoặc thời gian cập nhật",
        en: "Please enter transaction time or update time"
    },
    PARAMS_INVALID_FORMAT: {
        vi: "Định dạng tham số không hợp lệ",
        en: "Invalid parameter format"
    },
    EXCEED_DATE_RANGE_EXPORT: {
        vi: "Thời gian không quá 31 ngày.",
        en: "Just only export data in 31 days"
    },
    EXCEED_ONE_MONTH_RANGE_EXPORT: {
        vi: "Thời gian không quá 1 tháng.",
        en: "Just only export data in 1 month"
    },
    EXCEED_DATE_RANGE_EXPORT_60: {
        vi: "Thời gian không quá 60 ngày.",
        en: "Just only export data in 60 days"
    },
    EXCEED_YEAR_RANGE_EXPORT: {
        vi: "Thời gian không quá 1 năm.",
        en: "Just only export data in 1 year"
    },
    ERR_MIN_LENGTH_3: {
        vi: "Độ dài tối thiểu là 3 ký tự",
        en: "Minimum length is 3 characters"
    }
};

export const DEFAULT_VALIDATION_PREFIX = {
    vi: "Tiêu chí lọc không hợp lệ",
    en: "Invalid filter criteria"
};
