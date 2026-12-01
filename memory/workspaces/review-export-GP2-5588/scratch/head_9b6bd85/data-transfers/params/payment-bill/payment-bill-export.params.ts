// data-transfers/params/payment-bill-export.params.ts
import {
    IsDateString,
    IsNotEmpty,
    IsOptional,
    IsString,
    MinLength,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments
} from "class-validator";
import { MAX_YEAR_DAYS_EXPORT } from "../../../utils/constants";
import { isWithinOneCalendarMonth, vnStartOfDay } from "../../../utils/export-date-window";

/**
 * Ngày theo giờ VN. Trước đây đọc bằng `moment(iso, "YYYY-MM-DD")` nên lấy phần ngày UTC: 00:00 VN (17:00Z hôm trước)
 * bị lùi một ngày, khoảng mặc định 1 tháng của DS Đơn hàng thành 32 ngày và bị chặn (GP2-5588).
 */
const isOlderThanOneYear = (dateFr: string) =>
    vnStartOfDay(new Date()).diff(vnStartOfDay(dateFr), "days") > MAX_YEAR_DAYS_EXPORT;

@ValidatorConstraint({ name: "ExceedDateRange", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: ValidationArguments) {
        const params = args.object as any;
        if (!params.dateFr || !params.dateTo) {
            return true;
        }
        if (isOlderThanOneYear(params.dateFr)) {
            return false;
        }
        return isWithinOneCalendarMonth(params.dateFr, params.dateTo);
    }

    public defaultMessage(args: ValidationArguments) {
        const params = args.object as any;
        if (isOlderThanOneYear(params.dateFr)) {
            return "EXCEED_YEAR_RANGE_EXPORT";
        }
        return "EXCEED_ONE_MONTH_RANGE_EXPORT";
    }
}

export class PaymentBillExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public orderId?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantEmail?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public merchantTransId?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public partnerCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public payerMerchantCode?: string;

    @IsOptional()
    @IsString()
    @MinLength(3, { message: "ERR_MIN_LENGTH_3" })
    public payeeMerchantCode?: string;

    @IsOptional()
    @IsString()
    public serviceCode?: string;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRuleCheck(): boolean {
        return true;
    }
}
