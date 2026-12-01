import {
    IsDateString,
    IsNotEmpty,
    IsOptional,
    Validate,
    ValidatorConstraint,
    ValidatorConstraintInterface,
    ValidationArguments
} from "class-validator";
import moment from "moment";
import { MAX_DAYS_EXPORT, MAX_YEAR_DAYS_EXPORT } from "../../../utils/constants";

@ValidatorConstraint({ name: "ExceedDateRange", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(value: any, args: ValidationArguments) {
        const params = args.object as any;
        if (!params.dateFr || !params.dateTo) {
            return true;
        }

        const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
        const dateTo = moment(params.dateTo, "YYYY-MM-DD").startOf("day");
        const dateCurrent = moment().startOf("day");

        const daysFromNow = dateCurrent.diff(dateFr, "days");
        if (daysFromNow > MAX_YEAR_DAYS_EXPORT) {
            return false;
        }

        const rangeDays = dateTo.diff(dateFr, "days");
        if (rangeDays > MAX_DAYS_EXPORT) {
            return false;
        }

        return true;
    }

    public defaultMessage(args: ValidationArguments) {
        const params = args.object as any;
        const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
        const dateCurrent = moment().startOf("day");

        const daysFromNow = dateCurrent.diff(dateFr, "days");
        if (daysFromNow > MAX_YEAR_DAYS_EXPORT) {
            return "EXCEED_YEAR_RANGE_EXPORT";
        }

        return "EXCEED_DATE_RANGE_EXPORT";
    }
}
export class PaymentBillForCurrentMerchantExportParams {
    @IsNotEmpty({ message: "ERR_DATE_FR_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateFr: string;

    @IsNotEmpty({ message: "ERR_DATE_TO_REQUIRED" })
    @IsDateString({}, { message: "ERR_INVALID_DATE" })
    public dateTo: string;

    @IsOptional()
    @Validate(ExceedDateRangeValidator)
    public get dateRuleCheck(): boolean {
        return true;
    }
}
